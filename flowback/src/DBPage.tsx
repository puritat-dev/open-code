import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ColumnDef, TableDef } from './types';

const STORAGE_KEY = 'flowback_schema';

const COLUMN_TYPES = ['INT', 'BIGINT', 'VARCHAR(255)', 'TEXT', 'BOOLEAN', 'DATE', 'DATETIME', 'FLOAT', 'DECIMAL(10,2)', 'JSON', 'ENUM'];

function loadSchema(): TableDef[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
}
function saveSchema(s: TableDef[]) { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); }

export default function DBPage() {
  const navigate = useNavigate();
  const [schema, setSchema] = useState<TableDef[]>(loadSchema);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [dbName, setDbName] = useState(localStorage.getItem('flowback_dbname') || 'mydb');
  const [showNewTable, setShowNewTable] = useState(false);
  const initialDataSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => { saveSchema(schema); }, [schema]);
  useEffect(() => { localStorage.setItem('flowback_dbname', dbName); }, [dbName]);

  const activeTable = schema.find(t => t.name === selectedTable) || null;

  const addTable = (name: string) => {
    if (schema.some(t => t.name === name)) return alert('Table already exists');
    const newSchema = [...schema, { name, columns: [{ name: 'id', type: 'INT', nullable: false, primaryKey: true, autoIncrement: true, defaultValue: '' }], initialData: [] }];
    setSchema(newSchema);
    setSelectedTable(name);
    setShowNewTable(false);
  };

  const deleteTable = (name: string) => {
    if (!confirm(`Delete table "${name}"?`)) return;
    setSchema(prev => prev.filter(t => t.name !== name));
    setSelectedTable(prev => prev === name ? null : prev);
  };

  const updateCol = (tblName: string, colIdx: number, patch: Partial<ColumnDef>) => {
    setSchema(prev => prev.map(t => t.name !== tblName ? t : { ...t, columns: t.columns.map((c, i) => i === colIdx ? { ...c, ...patch } : c) }));
  };

  const addCol = (tblName: string) => {
    setSchema(prev => prev.map(t => t.name !== tblName ? t : { ...t, columns: [...t.columns, { name: '', type: 'VARCHAR(255)', nullable: true, primaryKey: false, autoIncrement: false, defaultValue: '' }] }));
  };

  const removeCol = (tblName: string, colIdx: number) => {
    setSchema(prev => prev.map(t => t.name !== tblName ? t : { ...t, columns: t.columns.filter((_, i) => i !== colIdx) }));
  };

  const updateInitialData = (tblName: string, rowIndex: number, colName: string, value: any) => {
    setSchema(prev => prev.map(t => {
      if (t.name !== tblName) return t;
      const newInitialData = [...(t.initialData || [])];
      if (!newInitialData[rowIndex]) newInitialData[rowIndex] = {};
      newInitialData[rowIndex][colName] = value;
      return { ...t, initialData: newInitialData };
    }));
  };

  const addInitialDataRow = (tblName: string) => {
    setSchema(prev => prev.map(t => {
      if (t.name !== tblName) return t;
      const newRow: Record<string, any> = {};
      t.columns.forEach(col => {
        if (col.defaultValue !== undefined && col.defaultValue !== null && col.defaultValue !== '') {
          newRow[col.name] = col.defaultValue;
        }
      });
      return { ...t, initialData: [...(t.initialData || []), newRow] };
    }));
  };

  const removeInitialDataRow = (tblName: string, rowIndex: number) => {
    setSchema(prev => prev.map(t => {
      if (t.name !== tblName) return t;
      return { ...t, initialData: (t.initialData || []).filter((_, i) => i !== rowIndex) };
    }));
  };

  const genCreateSQL = (tbl: TableDef) => {
    if (!tbl) return '';
    const cols = tbl.columns.map(c => {
      const parts = [`  ${c.name} ${c.type}`];
      if (!c.nullable) parts.push('NOT NULL');
      if (c.autoIncrement) parts.push('AUTO_INCREMENT');
      if (c.primaryKey) parts.push('PRIMARY KEY');
        if (c.defaultValue) parts.push(`DEFAULT '${c.defaultValue.replace(/'/g, "''")}'`);
      return parts.join(' ');
    });

    let sql = `CREATE TABLE IF NOT EXISTS \`${dbName}\`.\`${tbl.name}\` (\n${cols.join(',\n')}\n);`;

    if (tbl.initialData && tbl.initialData.length > 0) {
      const columnNames = tbl.columns.map(c => c.name);
      const valuesRows = tbl.initialData.map(rowData => {
        const rowValues = columnNames.map(colName => {
          const val = rowData[colName];
          return val === undefined || val === null ? 'NULL' : `'${String(val).replace(/'/g, "''")}'`;
        });
        return `(${rowValues.join(', ')})`;
      }).join(',\n      ');
      if (columnNames.length > 0 && valuesRows) {
        sql += `\n\nINSERT INTO \`${dbName}\`.\`${tbl.name}\` (${columnNames.join(', ')}) VALUES\n      ${valuesRows};`;
      }
    }
    return sql;
  };

  const copySQL = () => {
    if (!activeTable) return;
    navigator.clipboard.writeText(genCreateSQL(activeTable));
    alert('Copied!');
  };

  const copyAllSQL = () => {
    const all = schema.map(t => genCreateSQL(t)).join('\n\n');
    navigator.clipboard.writeText(all);
    alert('Copied all!');
  };

  const saveTable = () => {
    if (!activeTable) return;
    saveSchema(schema);
    alert(`Table \"${activeTable.name}\" saved successfully!`);
  };

  return (
    <div className="w-screen h-screen flex flex-col bg-[#f8f9fa] text-[#333] font-sans overflow-hidden">
      {/* Top bar */}
      <div className="h-11 flex items-center px-4 gap-3 shrink-0 text-[13px]" style={{ background: '#1a1a2ee6', color: '#fff' }}>
        <span className="font-bold text-[15px]">⚡ FlowBack</span>
        <span className="text-[#666]">|</span>
        <span className="text-[#8b5cf6] font-semibold">📐 DB Designer</span>
        <div className="flex-1" />
        <button onClick={() => navigate('/')} className="text-white bg-[#ffffff15] border border-[#ffffff30] rounded px-3 py-1 text-[12px] cursor-pointer">← Back to Flow</button>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left: Table explorer */}
        <div className="w-[260px] shrink-0 bg-white border-r border-[#e0e0e0] flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#eee] flex items-center justify-between">
            <span className="font-semibold text-[13px]">📂 Tables</span>
            <span className="text-[11px] text-[#888]">{schema.length} table{schema.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="flex-1 overflow-y-auto px-2 py-2">
            {schema.map(tbl => (
              <div key={tbl.name}
                onClick={() => setSelectedTable(tbl.name)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded text-[12px] cursor-pointer mb-0.5 ${selectedTable === tbl.name ? 'bg-[#eef2ff] text-[#4f46e5] font-semibold' : 'hover:bg-[#f5f5f5]'}`}>
                <span>📋</span>
                <span className="flex-1 truncate">{tbl.name}</span>
                <span className="text-[10px] text-[#aaa]">{tbl.columns.length} col</span>
                <button onClick={e => { e.stopPropagation(); deleteTable(tbl.name); }} className="text-[#ccc] hover:text-[#ef4444] text-[12px] bg-transparent border-none cursor-pointer px-0.5">✕</button>
              </div>
            ))}
            {schema.length === 0 && <div className="text-[12px] text-[#999] text-center mt-6">No tables yet</div>}
          </div>
          <div className="px-2 py-2 border-t border-[#eee]">
            {showNewTable ? (
              <NewTableInput onConfirm={addTable} onCancel={() => setShowNewTable(false)} />
            ) : (
              <button onClick={() => setShowNewTable(true)} className="w-full border border-dashed border-[#4f46e5] text-[#4f46e5] bg-transparent rounded py-1.5 text-[12px] font-semibold cursor-pointer hover:bg-[#eef2ff]">➕ New Table</button>
            )}
          </div>
        </div>

        {/* Center: Table designer */}
        <div className="flex-1 flex flex-col overflow-hidden bg-white">
          {activeTable ? (
            <>
              {/* Initial Data Section - 🖤 Supabase Dark Mode Grid Style */}
<div className="px-5 py-5 border-t border-[#2e2e2e] bg-[#1c1c1c] text-[#ededed]" ref={initialDataSectionRef}>
  <div className="flex items-center justify-between mb-3">
    <div>
      <h3 className="font-bold text-[14px] text-white flex items-center gap-2">
        📊 Initial Data <span className="text-[11px] font-normal text-[#888]">(กรอกข้อมูลเริ่มต้นสำหรับตาราง {activeTable.name})</span>
      </h3>
    </div>
    <button 
      onClick={() => addInitialDataRow(activeTable.name)}
      className="bg-[#2e2e2e] border border-[#444] text-[#ededed] hover:bg-[#3e3e3e] rounded px-3 py-1 text-[12px] font-medium flex items-center gap-1 cursor-pointer transition-colors shadow-sm"
    >
      ➕ Add Row
    </button>
  </div>

  {activeTable.columns.length === 0 ? (
    <div className="text-[12px] text-[#888] text-center py-8 bg-[#141414] border border-dashed border-[#444] rounded">
      กรุณาเพิ่ม Column ด้านบนก่อน เพื่อเริ่มสร้างตารางข้อมูล
    </div>
  ) : (
    <div className="w-full overflow-x-auto border border-[#2e2e2e] rounded bg-[#141414] custom-scrollbar">
      <table className="w-full border-collapse text-[13px] table-fixed min-w-max">
        <thead>
          <tr className="bg-[#1c1c1c] border-b border-[#2e2e2e] text-[11px] text-[#888] font-medium font-mono uppercase select-none">
            {/* ช่อง Checkbox หน้าสุด */}
            <th className="w-[40px] text-center py-2.5 border-r border-[#2e2e2e]">
              <input type="checkbox" className="accent-[#3ecf8e] rounded bg-[#2e2e2e] border-[#444] cursor-pointer" disabled />
            </th>
            
            {/* วนลูปแสดงคอลัมน์ตามของจริง */}
            {activeTable.columns.map(col => (
              <th key={col.name} className="text-left px-3 py-2.5 border-r border-[#2e2e2e] font-semibold tracking-wide text-[#aaa]">
                <div className="flex items-center gap-1.5 truncate">
                  {col.primaryKey && <span className="text-[#e11d48] text-[10px]" title="Primary Key">🔑</span>}
                  <span className="text-[#ededed] font-mono">{col.name || 'unnamed'}</span>
                  <span className="text-[9px] text-[#666] font-normal lowercase">{col.type}</span>
                </div>
              </th>
            ))}
            
            {/* ปุ่มบวกคอลลัมน์ขวาสุดเหมือนในรูป */}
            <th className="w-[50px] text-center bg-[#1c1c1c] cursor-pointer hover:bg-[#2e2e2e] text-[#666] hover:text-[#fff] transition-colors" 
                onClick={() => addCol(activeTable.name)} title="Add new column">
              <span className="text-[16px] font-normal">+</span>
            </th>
            
            {/* คอลัมน์ Action สำหรับลบแถว */}
            <th className="w-[50px] text-center text-[#666]">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#2e2e2e]">
          {(activeTable.initialData || []).map((rowData, rowIndex) => (
            <tr key={rowIndex} className="hover:bg-[#1c1c1c] group transition-colors">
              {/* Checkbox ในแต่ละแถว */}
              <td className="text-center border-r border-[#2e2e2e] py-2">
                <input type="checkbox" className="accent-[#3ecf8e] rounded bg-[#2e2e2e] border-[#444] cursor-pointer" />
              </td>
              
              {/* ช่องกรอกข้อมูล */}
              {activeTable.columns.map(col => (
                <td key={col.name} className="p-0 border-r border-[#2e2e2e] h-full relative">
                  <input
                    value={rowData[col.name] === undefined || rowData[col.name] === null ? '' : rowData[col.name]}
                    onChange={e => updateInitialData(activeTable.name, rowIndex, col.name, e.target.value)}
                    className="w-full h-full min-h-[34px] px-3 py-1.5 bg-transparent text-[#ededed] font-mono border-none outline-none focus:bg-[#242424] focus:ring-1 focus:ring-[#3ecf8e] focus:ring-inset box-border transition-all"
                    placeholder="NULL"
                    style={{ caretColor: '#3ecf8e' }} // ตัวกะพริบพิมพ์สีเขียวสไตล์เท่ๆ
                  />
                </td>
              ))}
              
              {/* ช่องใต้ปุ่มบวก (ปล่อยว่างไว้ให้ตรงช่องตาราง) */}
              <td className="border-r border-[#2e2e2e] bg-[#141414]"></td>
              
              {/* ปุ่มลบแถวข้อมูล */}
              <td className="text-center">
                <button 
                  onClick={() => removeInitialDataRow(activeTable.name, rowIndex)}
                  className="text-[#666] hover:text-[#ef4444] bg-transparent border-none cursor-pointer text-[12px] p-1 rounded hover:bg-[#2e2e2e] transition-colors"
                  title="Delete row"
                >
                  ✕
                </button>
              </td>
            </tr>
          ))}

          {/* กรณีไม่มีข้อมูลในตารางเลย */}
          {(activeTable.initialData || []).length === 0 && (
            <tr>
              <td colSpan={activeTable.columns.length + 3} className="text-center py-6 text-[#555] font-mono text-[12px] bg-[#101010]">
                -- No Data Rows --
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )}
</div>

              <div className="flex-1 overflow-y-auto px-5 py-4">
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="text-[11px] font-semibold text-[#888] uppercase">
                      <th className="text-left py-2 pr-2 border-b border-[#eee] w-[30%]">Column Name</th>
                      <th className="text-left py-2 px-2 border-b border-[#eee] w-[22%]">Type</th>
                      <th className="text-left py-2 px-2 border-b border-[#eee] w-[18%]">Default Value</th>
                      <th className="text-center py-2 px-2 border-b border-[#eee] w-[12%]">PK</th>
                      <th className="text-center py-2 px-2 border-b border-[#eee] w-[12%]">NN</th>
                      <th className="text-center py-2 px-2 border-b border-[#eee] w-[12%]">AI</th>
                      <th className="text-center py-2 pl-2 border-b border-[#eee] w-[12%]"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeTable.columns.map((col, i) => (
                      <tr key={i} className="border-b border-[#f0f0f0] hover:bg-[#fafafa]">
                        <td className="py-1.5 pr-2">
                          <input value={col.name} onChange={e => updateCol(activeTable.name, i, { name: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#ddd] text-[13px] font-mono box-border" placeholder="column_name" />
                        </td>
                        <td className="py-1.5 px-2">
                          <select value={col.type} onChange={e => updateCol(activeTable.name, i, { type: e.target.value })}
                            className="w-full px-1 py-1 rounded border border-[#ddd] text-[12px] bg-white">{COLUMN_TYPES.map(t => <option key={t} value={t}>{t}</option>)}</select>
                        </td>
                        <td className="py-1.5 px-2">
                          <input value={col.defaultValue || ''} onChange={e => updateCol(activeTable.name, i, { defaultValue: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#ddd] text-[13px] font-mono box-border" placeholder="default value" />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <input type="checkbox" checked={col.primaryKey} onChange={e => updateCol(activeTable.name, i, { primaryKey: e.target.checked, autoIncrement: e.target.checked ? col.autoIncrement : false })}
                            className="accent-[#4f46e5] w-4 h-4 cursor-pointer" />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <input type="checkbox" checked={col.nullable} onChange={e => updateCol(activeTable.name, i, { nullable: e.target.checked })}
                            className="accent-[#22c55e] w-4 h-4 cursor-pointer" />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <input type="checkbox" checked={col.autoIncrement} disabled={!col.primaryKey} onChange={e => updateCol(activeTable.name, i, { autoIncrement: e.target.checked })}
                            className="accent-[#3b82f6] w-4 h-4 cursor-pointer" />
                        </td>
                        <td className="py-1.5 pl-2 text-center">
                          <button onClick={() => removeCol(activeTable.name, i)} disabled={activeTable.columns.length <= 1}
                            className="text-[#ef4444] bg-transparent border-none cursor-pointer text-[14px] disabled:text-[#ddd] disabled:cursor-default">✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button onClick={() => addCol(activeTable.name)}
                  className="mt-3 w-full border border-dashed border-[#4f46e5] text-[#4f46e5] bg-transparent rounded py-2 text-[12px] font-semibold cursor-pointer hover:bg-[#eef2ff]">➕ Add Column</button>
              </div>

              {/* Initial Data Section */}
              <div className="px-5 py-4 border-t border-[#eee]" ref={initialDataSectionRef}>
                <h3 className="font-bold text-[14px] mb-3">Initial Data</h3>
                {activeTable.columns.length === 0 ? (
                  <div className="text-[12px] text-[#999] text-center py-6 bg-[#fafafa] rounded">Add columns first to define initial data.</div>
                ) : (
                  <>
                    <table className="w-full border-collapse text-[13px]">
                      <thead>
                        <tr className="text-[11px] font-semibold text-[#888] uppercase">
                          {activeTable.columns.map(col => (
                            <th key={col.name} className="text-left py-2 pr-2 border-b border-[#eee]">{col.name} ({col.type.split('(')[0]})</th>
                          ))}
                          <th className="text-center py-2 pl-2 border-b border-[#eee] w-[40px]"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeTable.initialData || []).map((rowData, rowIndex) => (
                          <tr key={rowIndex} className="border-b border-[#f0f0f0] hover:bg-[#fafafa]">
                            {activeTable.columns.map(col => (
                              <td key={col.name} className="py-1.5 pr-2">
                                <input
                                  value={rowData[col.name] === undefined || rowData[col.name] === null ? '' : rowData[col.name]}
                                  onChange={e => updateInitialData(activeTable.name, rowIndex, col.name, e.target.value)}
                                  className="w-full px-2 py-1 rounded border border-[#ddd] text-[13px] font-mono box-border"
                                  placeholder={col.defaultValue || ''}
                                />
                              </td>
                            ))}
                            <td className="py-1.5 pl-2 text-center">
                              <button onClick={() => removeInitialDataRow(activeTable.name, rowIndex)}
                                className="text-[#ef4444] bg-transparent border-none cursor-pointer text-[14px]">✕</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <button onClick={() => addInitialDataRow(activeTable.name)}
                      className="mt-3 w-full border border-dashed border-[#4f46e5] text-[#4f46e5] bg-transparent rounded py-2 text-[12px] font-semibold cursor-pointer hover:bg-[#eef2ff]">➕ Add Data Row</button>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-[#bbb] text-[15px]">
              <div className="text-center">
                <div className="text-[40px] mb-3">🗄️</div>
                <div>Select a table from the sidebar, or create a new one</div>
              </div>
            </div>
          )}
        </div>

        {/* Right: SQL preview */}
        <div className="w-[340px] shrink-0 bg-[#1e1e1e] text-[#d4d4d4] flex flex-col overflow-hidden border-l border-[#333]">
          <div className="px-4 py-2.5 border-b border-[#333] flex items-center justify-between shrink-0 text-[12px]">
            <span className="font-semibold">SQL Preview</span>
            <div className="flex gap-2">
              {schema.length > 0 && <button onClick={copyAllSQL} className="text-[#888] bg-transparent border border-[#555] rounded px-2 py-0.5 text-[10px] cursor-pointer hover:text-[#fff]">Copy All</button>}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap">
            {activeTable ? genCreateSQL(activeTable) : schema.length > 0 ? 'Select a table to preview' : 'No tables defined yet'}
          </div>
          {schema.length > 1 && (
            <div className="px-4 py-2 border-t border-[#333] text-[11px] text-[#888] shrink-0">
              All tables will be generated in: <span className="text-[#22c55e] font-semibold">{dbName}</span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom bar: DB connection info */}
      <div className="h-10 flex items-center px-4 gap-4 shrink-0 text-[12px] bg-white border-t border-[#e0e0e0]">
        <span className="font-semibold text-[#888]">🗄️ Database</span>
        <label className="flex items-center gap-1.5">
          <span className="text-[#999]">Name:</span>
          <input value={dbName} onChange={e => setDbName(e.target.value)} className="px-2 py-0.5 border border-[#ddd] rounded text-[12px] w-28 box-border" />
        </label>
        <span className="text-[#ddd]">|</span>
        <span className="text-[#999]">Schema will be created on Generate → backend auto-creates database & tables</span>
        <div className="flex-1" />
        <span className="text-[#aaa] text-[11px]">{schema.reduce((a, t) => a + t.columns.length, 0)} total columns</span>
      </div>
    </div>
  );
}

function NewTableInput({ onConfirm, onCancel }: { onConfirm: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  return (
    <div className="flex gap-1">
      <input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && name && onConfirm(name)} placeholder="table name"
        className="flex-1 px-2 py-1 border border-[#4f46e5] rounded text-[12px] box-border outline-none focus:ring-1 focus:ring-[#4f46e5]" autoFocus />
      <button onClick={() => name && onConfirm(name)} className="bg-[#4f46e5] text-white border-none rounded px-2 text-[12px] cursor-pointer">OK</button>
      <button onClick={onCancel} className="bg-transparent border border-[#ddd] rounded px-2 text-[12px] cursor-pointer">✕</button>
    </div>
  );
}
