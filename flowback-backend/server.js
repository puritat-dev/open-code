const express = require('express');
const cors = require('cors');
const fs = require('fs');
const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.post('/api/generate', (req, res) => {
  try {
    const { dbConfig, schema, folders, rootFiles, conditions, responses, queries, inserts, updates, deletes, edges } = req.body;

    // Build lookup maps
    const condMap = {}, respMap = {}, queryMap = {}, insertMap = {}, updateMap = {}, deleteMap = {};
    for (const c of conditions || []) condMap[c.id] = c;
    for (const r of responses || []) respMap[r.id] = r;
    for (const q of queries || []) queryMap[q.id] = q;
    for (const i of inserts || []) insertMap[i.id] = i;
    for (const u of updates || []) updateMap[u.id] = u;
    for (const d of deletes || []) deleteMap[d.id] = d;

    // Build adjacency graph: { nodeId -> [{ target, handle }] }
    const graph = {};
    for (const e of edges || []) {
      if (!graph[e.source]) graph[e.source] = [];
      graph[e.source].push({ target: e.target, handle: e.sourceHandle });
    }

    function getType(id) {
      if (condMap[id]) return 'condition';
      if (respMap[id]) return 'response';
      if (queryMap[id]) return 'query';
      if (insertMap[id]) return 'insert';
      if (updateMap[id]) return 'update';
      if (deleteMap[id]) return 'delete';
      return 'unknown';
    }

    function escapeVal(v) {
      if (v === undefined || v === null) return 'NULL'; // Explicitly handle NULL
      if (!isNaN(Number(v))) return v;
      return `'${String(v).replace(/'/g, "\\'")}'`;
    }

    function genWhere(n) {
      if (!n.whereField) return '';
      return ` WHERE ${n.whereField} ${n.whereOp || '='} ${escapeVal(n.whereVal)}`;
    }

    function genCondExpr(c) {
      const rhs = escapeVal(c.value);
      switch (c.operator) {
        case '===': case '==': return `body.${c.field} === ${rhs}`;
        case '!==': case '!=': return `body.${c.field} !== ${rhs}`;
        case '>':  return `body.${c.field} > ${rhs}`;
        case '<':  return `body.${c.field} < ${rhs}`;
        case '>=': return `body.${c.field} >= ${rhs}`;
        case '<=': return `body.${c.field} <= ${rhs}`;
        case 'contains': return `String(body.${c.field}).includes(${rhs})`;
        default:   return `body.${c.field} === ${rhs}`;
      }
    }

    function traverse(nodeId, indent) {
      const type = getType(nodeId);
      const ind = '  '.repeat(indent);
      const next = graph[nodeId] || [];

      // Response is terminal
      if (type === 'response') {
        const r = respMap[nodeId];
        let body = r.body || '{}';
        try { body = JSON.stringify(JSON.parse(body)); } catch {}
        return `${ind}res.status(${r.statusCode || 200}).json(${body});\n${ind}return;\n`;
      }

      // Condition branches
      if (type === 'condition') {
        const c = condMap[nodeId];
        const cond = genCondExpr(c);
        const trueEdge = next.find(e => e.handle === 'true');
        const falseEdge = next.find(e => e.handle !== 'true');
        let code = `${ind}if (${cond}) {\n`;
        if (trueEdge) code += traverse(trueEdge.target, indent + 1);
        code += `${ind}} else {\n`;
        if (falseEdge) code += traverse(falseEdge.target, indent + 1);
        code += `${ind}}\n`;
        return code;
      }

      // No children → nothing to do
      if (next.length === 0) return '';

      // Non‑terminal nodes: emit code then follow first child
      let code = '';

      if (type === 'query') {
        const q = queryMap[nodeId];
        code += `${ind}const [qResult] = await db.execute(\`SELECT ${q.fields || '*'} FROM ${q.table}${genWhere(q)}\`);\n`;
      } else if (type === 'insert') {
        const ins = insertMap[nodeId];
        const rows = Array.isArray(ins.rows) ? ins.rows : [];
        if (rows.length > 0) {
          const cols = rows.map(r => r.field).join(', ');
          const vals = rows.map(r => escapeVal(r.value)).join(', ');
          code += `${ind}await db.execute(\`INSERT INTO ${ins.table} (${cols}) VALUES (${vals})\`);\n`;
        }
      } else if (type === 'update') {
        const u = updateMap[nodeId];
        if (u.setField) {
          code += `${ind}await db.execute(\`UPDATE ${u.table} SET ${u.setField} = ${escapeVal(u.setVal)}${genWhere(u)}\`);\n`;
        }
      } else if (type === 'delete') {
        const d = deleteMap[nodeId];
        code += `${ind}await db.execute(\`DELETE FROM ${d.table}${genWhere(d)}\`);\n`;
      }

      code += traverse(next[0].target, indent);
      return code;
    }

    // Generate CREATE TABLE statements
    let schemaCode = '';
    for (const tbl of schema || []) {
      const cols = (tbl.columns || []).map(c => {
        const parts = [`  ${c.name} ${c.type}`];
        if (!c.nullable) parts.push('NOT NULL');
        if (c.autoIncrement) parts.push('AUTO_INCREMENT');
        if (c.primaryKey) parts.push('PRIMARY KEY');
        if (c.defaultValue) parts.push(`DEFAULT '${String(c.defaultValue).replace(/'/g, "''")}'`);
        return parts.join(' ');
      });
      if (cols.length > 0) {
        schemaCode += `\n    await db.execute(\`CREATE TABLE IF NOT EXISTS ${tbl.table} (\n${cols.join(',\n')}\n)\`);`;
      }

      // Add INSERT statements for initial data
      if (tbl.initialData && tbl.initialData.length > 0) {
        const columnNames = tbl.columns.map(c => c.name);
        const valuesRows = tbl.initialData.map(rowData => {
          const rowValues = columnNames.map(colName => {
            const val = rowData[colName];
            return escapeVal(val); // Use the refined escapeVal
          });
          return `(${rowValues.join(', ')})`;
        }).join(',\n      ');
        if (columnNames.length > 0 && valuesRows) {
          schemaCode += `\n    await db.execute(\`INSERT INTO ${tbl.table} (${columnNames.join(', ')}) VALUES\n      ${valuesRows}\`);`;
        }
      }
    }

    // Collect all API entry points (root files + folder files)
    const allApis = [
      ...(rootFiles || []),
      ...(folders || []).flatMap(f => f.files || []),
    ];

    let routesCode = '';
    for (const api of allApis) {
      const method = (api.method || 'POST').toLowerCase();
      const path = api.path.startsWith('/') ? api.path : `/${api.path}`;
      const out = graph[api.id] || [];

      let body = `    res.json({ message: 'ok' });\n`;
      if (out.length > 0) {
        body = traverse(out[0].target, 1);
      }

      routesCode += `\napp.${method}('${path}', async (req, res) => {\n`;
      routesCode += `  const body = req.body;\n`;
      routesCode += `  const db = await mysql.createConnection(DB_CONFIG);\n`;
      routesCode += `  try {\n`;
      routesCode += body;
      routesCode += `  } catch (err) {\n`;
      routesCode += `    res.status(500).json({ error: err.message });\n`;
      routesCode += `  } finally {\n`;
      routesCode += `    await db.end();\n`;
      routesCode += `  }\n`;
      routesCode += `});\n`;
    }

    const serverCode = `const express = require('express');
const mysql = require('mysql2/promise');
const app = express();
app.use(express.json());

const DB_CONFIG = {
  host: process.env.DB_HOST || '${dbConfig?.host || 'localhost'}',
  port: parseInt(process.env.DB_PORT || '${dbConfig?.port || 3306}'),
  user: process.env.DB_USER || '${dbConfig?.user || 'root'}',
  password: process.env.DB_PASSWORD || '${dbConfig?.password || ''}',
  database: process.env.DB_NAME || '${dbConfig?.database || 'mydb'}',
};

${schemaCode ? `
// ── Auto-create database + tables on startup ──
async function initSchema() {
  const NO_DB = { host: DB_CONFIG.host, port: DB_CONFIG.port, user: DB_CONFIG.user, password: DB_CONFIG.password };
  const db = await mysql.createConnection(NO_DB);
  try {
    await db.execute(\`CREATE DATABASE IF NOT EXISTS \\\`\${DB_CONFIG.database}\\\`\`);
    await db.execute(\`USE \\\`\${DB_CONFIG.database}\\\`\`);${schemaCode}
  } finally { await db.end(); }
}
initSchema().catch(err => console.error('Schema init error:', err.message));
` : ''}${routesCode}
app.listen(8000, () => console.log('FlowBack API running on port 8000'));
`;

    fs.writeFileSync('output-server.js', serverCode);
    res.json({ message: 'Generate success!', fileCreated: 'output-server.js', code: serverCode });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`FlowBack Backend running on port ${PORT}`));
