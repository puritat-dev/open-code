import { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import type { TableDef } from './types';
import {
  ReactFlow, MiniMap, Controls, Background, BackgroundVariant,
  useNodesState, useEdgesState, addEdge, Handle, Position, NodeResizer,
  type Node, type Edge, type NodeProps, type Connection,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const METHOD_COLORS: Record<string, string> = {
  GET: '#22c55e', POST: '#3b82f6', PUT: '#f97316', PATCH: '#a855f7', DELETE: '#ef4444',
};

// ─── Types ──────────────────────────────────────────────
type ApiNodeData = Record<string, unknown> & {
  nodeId: string; path: string; method: string; url: string; headers: string; body: string;
  onChange: (id: string, f: string, v: string) => void;
};
type ConditionNodeData = Record<string, unknown> & {
  nodeId: string; field: string; operator: string; value: string;
  onChange: (id: string, f: string, v: string) => void;
};
type ResponseNodeData = Record<string, unknown> & {
  nodeId: string; statusCode: string; body: string;
  onChange: (id: string, f: string, v: string) => void;
};
type QueryNodeData = Record<string, unknown> & {
  nodeId: string; table: string; fields: string; whereField: string; whereOp: string; whereVal: string;
  onChange: (id: string, f: string, v: string) => void;
};
type InsertRow = { field: string; value: string };
type InsertNodeData = Record<string, unknown> & {
  nodeId: string; table: string; rows: InsertRow[];
  onChange: (id: string, f: string, v: string) => void;
};
type UpdateNodeData = Record<string, unknown> & {
  nodeId: string; table: string; setField: string; setVal: string; whereField: string; whereOp: string; whereVal: string;
  onChange: (id: string, f: string, v: string) => void;
};
type DeleteNodeData = Record<string, unknown> & {
  nodeId: string; table: string; whereField: string; whereOp: string; whereVal: string;
  onChange: (id: string, f: string, v: string) => void;
};
type FolderNodeData = Record<string, unknown> & { folderName: string };
type DbConfig = { host: string; port: string; database: string; user: string; password: string };
type SendResult = { status: number; statusText: string; headers: string; body: string; time: number };

const OPS = ['===', '!==', 'contains', '>', '<', '>=', '<='];
const DB_OPS = ['=', '!=', '>', '<', '>=', '<=', 'LIKE', 'IN'];
const NODE_COLORS: Record<string, string> = {
  apiNode: '#6366f1', conditionNode: '#f59e0b', responseNode: '#8b5cf6',
  queryNode: '#22c55e', insertNode: '#0ea5e9', updateNode: '#f97316', deleteNode: '#ef4444',
};

// ─── Node Components ───────────────────────────────────
function NodeBase({ children, type, selected, style }: any) {
  const c = NODE_COLORS[type] || '#999';
  return (
    <div className="bg-white rounded-lg p-3 min-w-[180px] text-[13px] font-sans box-border overflow-hidden" style={{ border: `2px solid ${c}`, ...style }}>
      <NodeResizer color={c} isVisible={selected} minWidth={180} minHeight={60} />
      {children}
    </div>
  );
}

const ApiCustomNode = ({ data, selected }: NodeProps) => {
  const d = data as unknown as ApiNodeData;
  return (<NodeBase type="apiNode" selected={selected}>
    <Handle type="target" position={Position.Left} />
    <div className="font-bold text-[#333] text-[13px] truncate mb-1">📄 {d.path}</div>
    <input className="w-full px-1.5 py-1 rounded border border-[#ddd] text-[11px] box-border" placeholder="https://api.example.com/endpoint" value={d.url} onChange={(e) => d.onChange(d.nodeId, 'url', e.target.value)} />
    <Handle type="source" position={Position.Right} />
  </NodeBase>);
};

const ConditionNode = ({ data, selected }: NodeProps) => {
  const d = data as unknown as ConditionNodeData;
  return (<NodeBase type="conditionNode" selected={selected}>
    <Handle type="target" position={Position.Left} />
    <div className="font-bold text-[#d97706] mb-1.5 text-[12px]">🔀 If / Else</div>
    <div className="flex gap-1 mb-1"><input className="flex-1 px-1.5 py-1 rounded border border-[#ddd] text-[11px] font-mono box-border" placeholder="req.body.role" value={d.field} onChange={e => d.onChange(d.nodeId, 'field', e.target.value)} /></div>
    <div className="flex gap-1"><select value={d.operator} onChange={e => d.onChange(d.nodeId, 'operator', e.target.value)} className="px-1 py-1 rounded border border-[#ddd] text-[11px] bg-white">{OPS.map(o => <option key={o} value={o}>{o}</option>)}</select><input className="flex-1 px-1.5 py-1 rounded border border-[#ddd] text-[11px] box-border" placeholder="admin" value={d.value} onChange={e => d.onChange(d.nodeId, 'value', e.target.value)} /></div>
    <Handle type="source" position={Position.Right} id="true" style={{ top: '38%', background: '#22c55e', border: '2px solid #22c55e', width: 10, height: 10 }} />
    <Handle type="source" position={Position.Right} id="false" style={{ top: '68%', background: '#ef4444', border: '2px solid #ef4444', width: 10, height: 10 }} />
  </NodeBase>);
};

const ResponseNode = ({ data, selected }: NodeProps) => {
  const d = data as unknown as ResponseNodeData;
  return (<NodeBase type="responseNode" selected={selected}>
    <Handle type="target" position={Position.Left} />
    <div className="flex items-center gap-2 mb-1.5"><span className="font-bold text-[#7c3aed] text-[12px]">📦 Response</span><input value={d.statusCode} onChange={e => d.onChange(d.nodeId, 'statusCode', e.target.value)} className="w-12 px-1 py-0.5 rounded border border-[#ddd] text-[11px] font-mono text-center box-border" placeholder="200" /></div>
    <textarea value={d.body} onChange={e => d.onChange(d.nodeId, 'body', e.target.value)} placeholder='{ "message": "ok" }' rows={2} className="w-full p-1.5 rounded border border-[#ddd] text-[11px] font-mono resize-y box-border" />
  </NodeBase>);
};

const QueryNode = ({ data, selected }: NodeProps) => {
  const d = data as unknown as QueryNodeData;
  return (<NodeBase type="queryNode" selected={selected}>
    <Handle type="target" position={Position.Left} />
    <div className="font-bold text-[#16a34a] text-[12px] mb-1.5">🗄️ SELECT</div>
    <input className="w-full px-1.5 py-1 rounded border border-[#ddd] text-[11px] font-mono box-border mb-1" placeholder="table name" value={d.table} onChange={e => d.onChange(d.nodeId, 'table', e.target.value)} />
    <input className="w-full px-1.5 py-1 rounded border border-[#ddd] text-[11px] font-mono box-border mb-1" placeholder="*  หรือ  id, name, email" value={d.fields} onChange={e => d.onChange(d.nodeId, 'fields', e.target.value)} />
    <div className="flex gap-1"><input className="flex-1 px-1 py-0.5 rounded border border-[#ddd] text-[10px] font-mono box-border" placeholder="WHERE (leave empty = all)" value={d.whereField} onChange={e => d.onChange(d.nodeId, 'whereField', e.target.value)} /><select value={d.whereOp} onChange={e => d.onChange(d.nodeId, 'whereOp', e.target.value)} className="px-1 py-0.5 rounded border border-[#ddd] text-[10px] bg-white">{DB_OPS.map(o => <option key={o} value={o}>{o}</option>)}</select><input className="w-14 px-1 py-0.5 rounded border border-[#ddd] text-[10px] box-border" placeholder="val" value={d.whereVal} onChange={e => d.onChange(d.nodeId, 'whereVal', e.target.value)} /></div>
    <Handle type="source" position={Position.Right} />
  </NodeBase>);
};

const InsertNode = ({ data, selected }: NodeProps) => {
  const d = data as unknown as InsertNodeData;
  if (!Array.isArray(d.rows)) { d.rows = [{ field: '', value: '' }]; (d as any).values = undefined; }
  const rows = d.rows;
  const setRows = (r: InsertRow[]) => d.onChange(d.nodeId, 'rows', r as any);
  return (<NodeBase type="insertNode" selected={selected}>
    <Handle type="target" position={Position.Left} />
    <div className="font-bold text-[#0284c7] text-[12px] mb-1.5">➕ INSERT</div>
    <input className="w-full px-1.5 py-1 rounded border border-[#ddd] text-[11px] font-mono box-border mb-1" placeholder="users" value={d.table} onChange={e => d.onChange(d.nodeId, 'table', e.target.value)} />
    {rows.map((r, i) => (
      <div key={i} className="flex gap-1 mb-1 items-center">
        <input className="flex-1 px-1 py-0.5 rounded border border-[#ddd] text-[10px] font-mono box-border" placeholder="column" value={r.field} onChange={e => { const c = [...rows]; c[i].field = e.target.value; setRows(c); }} />
        <span className="text-[#999] text-[10px]">=</span>
        <input className="flex-1 px-1 py-0.5 rounded border border-[#ddd] text-[10px] box-border" placeholder="value" value={r.value} onChange={e => { const c = [...rows]; c[i].value = e.target.value; setRows(c); }} />
        <button onClick={() => setRows(rows.filter((_, j) => j !== i))} className="text-[#ef4444] bg-transparent border-none cursor-pointer text-[10px] px-0.5">✕</button>
      </div>
    ))}
    <button onClick={() => setRows([...rows, { field: '', value: '' }])} className="text-[#0284c7] bg-transparent border border-dashed border-[#0284c7] rounded px-1.5 py-0.5 text-[10px] cursor-pointer w-full">➕ Row</button>
    <Handle type="source" position={Position.Right} />
  </NodeBase>);
};

const UpdateNode = ({ data, selected }: NodeProps) => {
  const d = data as unknown as UpdateNodeData;
  return (<NodeBase type="updateNode" selected={selected}>
    <Handle type="target" position={Position.Left} />
    <div className="font-bold text-[#ea580c] text-[12px] mb-1.5">✏️ UPDATE</div>
    <input className="w-full px-1.5 py-1 rounded border border-[#ddd] text-[11px] font-mono box-border mb-1" placeholder="users" value={d.table} onChange={e => d.onChange(d.nodeId, 'table', e.target.value)} />
    <div className="flex gap-1 mb-1"><input className="flex-1 px-1 py-0.5 rounded border border-[#ddd] text-[10px] font-mono box-border" placeholder="SET field" value={d.setField} onChange={e => d.onChange(d.nodeId, 'setField', e.target.value)} /><input className="flex-1 px-1 py-0.5 rounded border border-[#ddd] text-[10px] box-border" placeholder="= val" value={d.setVal} onChange={e => d.onChange(d.nodeId, 'setVal', e.target.value)} /></div>
    <div className="flex gap-1"><input className="flex-1 px-1 py-0.5 rounded border border-[#ddd] text-[10px] font-mono box-border" placeholder="WHERE field" value={d.whereField} onChange={e => d.onChange(d.nodeId, 'whereField', e.target.value)} /><select value={d.whereOp} onChange={e => d.onChange(d.nodeId, 'whereOp', e.target.value)} className="px-1 py-0.5 rounded border border-[#ddd] text-[10px] bg-white">{DB_OPS.map(o => <option key={o} value={o}>{o}</option>)}</select><input className="w-14 px-1 py-0.5 rounded border border-[#ddd] text-[10px] box-border" placeholder="val" value={d.whereVal} onChange={e => d.onChange(d.nodeId, 'whereVal', e.target.value)} /></div>
    <Handle type="source" position={Position.Right} />
  </NodeBase>);
};

const DeleteNode = ({ data, selected }: NodeProps) => {
  const d = data as unknown as DeleteNodeData;
  return (<NodeBase type="deleteNode" selected={selected}>
    <Handle type="target" position={Position.Left} />
    <div className="font-bold text-[#dc2626] text-[12px] mb-1.5">🗑️ DELETE</div>
    <input className="w-full px-1.5 py-1 rounded border border-[#ddd] text-[11px] font-mono box-border mb-1" placeholder="users" value={d.table} onChange={e => d.onChange(d.nodeId, 'table', e.target.value)} />
    <div className="flex gap-1"><input className="flex-1 px-1 py-0.5 rounded border border-[#ddd] text-[10px] font-mono box-border" placeholder="WHERE field" value={d.whereField} onChange={e => d.onChange(d.nodeId, 'whereField', e.target.value)} /><select value={d.whereOp} onChange={e => d.onChange(d.nodeId, 'whereOp', e.target.value)} className="px-1 py-0.5 rounded border border-[#ddd] text-[10px] bg-white">{DB_OPS.map(o => <option key={o} value={o}>{o}</option>)}</select><input className="w-14 px-1 py-0.5 rounded border border-[#ddd] text-[10px] box-border" placeholder="val" value={d.whereVal} onChange={e => d.onChange(d.nodeId, 'whereVal', e.target.value)} /></div>
    <Handle type="source" position={Position.Right} />
  </NodeBase>);
};

const FolderCustomNode = ({ data, selected }: NodeProps) => {
  const d = data as unknown as FolderNodeData;
  return (<div className="w-full h-full rounded-xl p-2.5 font-sans box-border relative" style={{ background: 'rgba(240, 196, 25, 0.08)', border: '2px dashed #f0c419' }}>
    <NodeResizer color="#f0c419" minWidth={200} minHeight={200} isVisible={selected} />
    <div className="font-bold text-[#dca400] text-[14px] cursor-move">📁 {d.folderName}</div>
  </div>);
};

const nodeTypes = {
  apiNode: ApiCustomNode, conditionNode: ConditionNode, responseNode: ResponseNode,
  queryNode: QueryNode, insertNode: InsertNode, updateNode: UpdateNode, deleteNode: DeleteNode,
  folderNode: FolderCustomNode,
};

// ─── App ───────────────────────────────────────────────
export default function App() {
  const navigate = useNavigate();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [targetLanguage, setTargetLanguage] = useState('nodejs');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<SendResult | null>(null);
  const [showDbConfig, setShowDbConfig] = useState(false);
  const [dbConfig, setDbConfig] = useState<DbConfig>({ host: 'localhost', port: '3306', database: 'mydb', user: 'root', password: '' });

  const selectedNode = nodes.find(n => n.id === selectedNodeId);
  const selectedDataType = selectedNode?.type;
  const selectedApiData = selectedNode?.data as unknown as ApiNodeData | undefined;

  const onConnect = useCallback((params: Connection) => setEdges(eds => addEdge(params, eds)), [setEdges]);
  const onNodeDataChange = (nodeId: string, field: string, newValue: string) => setNodes(nds => nds.map(n => n.id === nodeId ? { ...n, data: { ...n.data, [field]: newValue } } : n));

  const handleAdd = (type: string, defaults: Record<string, any>, label: string) => {
    if (type === 'apiNode') {
      const p = prompt('API path:', 'api/route') || 'api/route';
      setNodes(nds => nds.concat({ id: `${label}_${Date.now()}`, type, position: { x: 300 + Math.random() * 100, y: 150 + Math.random() * 100 }, data: { nodeId: '', ...defaults, path: p, onChange: onNodeDataChange } }));
    } else {
      setNodes(nds => nds.concat({ id: `${label}_${Date.now()}`, type, position: { x: 500 + Math.random() * 100, y: 100 + Math.random() * 200 }, data: { nodeId: '', ...defaults, onChange: onNodeDataChange } }));
    }
  };

  // Auto-set nodeId after add
  useEffect(() => { setNodes(nds => nds.map(n => { if (!n.data.nodeId) return { ...n, data: { ...n.data, nodeId: n.id } }; return n; })); }, [nodes.length]);

  // ─── Drag into folder ──────────────────────────
  const onNodeDragStop = (_event: any, draggedNode: Node) => {
    if (draggedNode.type !== 'apiNode') return;
    const parentNode = draggedNode.parentId ? nodes.find(n => n.id === draggedNode.parentId) : undefined;
    const absX = parentNode ? draggedNode.position.x + parentNode.position.x : draggedNode.position.x;
    const absY = parentNode ? draggedNode.position.y + parentNode.position.y : draggedNode.position.y;
    const targetFolder = nodes.find(node => {
      if (node.type !== 'folderNode' || node.id === draggedNode.parentId) return false;
      const fw = (node.style as any)?.width || 260, fh = (node.style as any)?.height || 300;
      return absX >= node.position.x && absX <= node.position.x + fw && absY >= node.position.y && absY <= node.position.y + fh;
    });
    const stayedInParent = draggedNode.parentId && !targetFolder && nodes.some(n => {
      if (n.id !== draggedNode.parentId) return false;
      const fw = (n.style as any)?.width || 260, fh = (n.style as any)?.height || 300;
      return absX >= n.position.x && absX <= n.position.x + fw && absY >= n.position.y && absY <= n.position.y + fh;
    });
    setNodes(nds => nds.map(node => {
      if (node.id === draggedNode.id) {
        if (targetFolder) return { ...node, parentId: targetFolder.id, position: { x: absX - targetFolder.position.x, y: absY - targetFolder.position.y } };
        if (!stayedInParent) return { ...node, parentId: undefined, position: { x: absX, y: absY } };
      }
      return node;
    }));
  };

  // ─── Send test request ─────────────────────────
  const handleSend = async () => {
    if (!selectedApiData?.url) return;
    let h = {}, b;
    try { h = JSON.parse(selectedApiData.headers || '{}'); } catch {}
    try { b = JSON.parse(selectedApiData.body || '{}'); } catch { b = selectedApiData.body; }
    setSending(true); setSendResult(null);
    const t = performance.now();
    try {
      const method = selectedApiData.method || 'POST';
      const r = await fetch(selectedApiData.url, { method, headers: { 'Content-Type': 'application/json', ...h }, body: method !== 'GET' && b ? JSON.stringify(b) : undefined });
      const rh: Record<string, string> = {}; r.headers.forEach((v, k) => { rh[k] = v; });
      setSendResult({ status: r.status, statusText: r.statusText, headers: JSON.stringify(rh, null, 2), body: await r.text(), time: Math.round(performance.now() - t) });
    } catch (err: any) { setSendResult({ status: 0, statusText: 'Network Error', headers: '', body: err.message, time: Math.round(performance.now() - t) }); }
    setSending(false);
  };

  // ─── Generate backend ──────────────────────────
  const handleGenerateBackend = async () => {
    const storedSchema: TableDef[] = (() => { try { return JSON.parse(localStorage.getItem('flowback_schema') || '[]'); } catch { return []; } })();
    const generateSchema = storedSchema.map(tbl => ({ table: tbl.name, columns: tbl.columns }));
    const folderData = nodes.filter(n => n.type === 'folderNode').map(f => ({
      id: f.id, name: (f.data as any).folderName,
      files: nodes.filter(n => n.parentId === f.id).map(file => ({ id: file.id, path: (file.data as ApiNodeData).path, method: (file.data as ApiNodeData).method })),
    }));
    const bs = {
      language: targetLanguage, dbConfig, schema: generateSchema, folders: folderData,
      rootFiles: nodes.filter(n => n.type === 'apiNode' && !n.parentId).map(file => ({ id: file.id, path: (file.data as ApiNodeData).path, method: (file.data as ApiNodeData).method })),
      conditions: nodes.filter((n): n is Node & { data: ConditionNodeData } => n.type === 'conditionNode').map(c => ({ id: c.id, field: c.data.field, operator: c.data.operator, value: c.data.value })),
      responses: nodes.filter((n): n is Node & { data: ResponseNodeData } => n.type === 'responseNode').map(r => ({ id: r.id, statusCode: r.data.statusCode, body: r.data.body })),
      queries: nodes.filter((n): n is Node & { data: QueryNodeData } => n.type === 'queryNode').map(q => ({ id: q.id, table: q.data.table, fields: q.data.fields, whereField: q.data.whereField, whereOp: q.data.whereOp, whereVal: q.data.whereVal })),
      inserts: nodes.filter((n): n is Node & { data: InsertNodeData } => n.type === 'insertNode').map(i => ({ id: i.id, table: i.data.table, rows: i.data.rows })),
      updates: nodes.filter((n): n is Node & { data: UpdateNodeData } => n.type === 'updateNode').map(u => ({ id: u.id, table: u.data.table, setField: u.data.setField, setVal: u.data.setVal, whereField: u.data.whereField, whereOp: u.data.whereOp, whereVal: u.data.whereVal })),
      deletes: nodes.filter((n): n is Node & { data: DeleteNodeData } => n.type === 'deleteNode').map(d => ({ id: d.id, table: d.data.table, whereField: d.data.whereField, whereOp: d.data.whereOp, whereVal: d.data.whereVal })),
      edges: edges.map(e => ({ source: e.source, target: e.target, sourceHandle: e.sourceHandle })),
    };
    try { await (await fetch('http://localhost:5000/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bs) })).json(); alert('Generate success!'); } catch { alert('Please run backend on port 5000'); }
  };

  // ─── Render ────────────────────────────────────
  const handleDeleteNode = () => {
    if (!selectedNodeId) return;
    setNodes(nds => nds.filter(n => n.id !== selectedNodeId && n.parentId !== selectedNodeId));
    setEdges(eds => eds.filter(e => e.source !== selectedNodeId && e.target !== selectedNodeId));
    setSelectedNodeId(null);
  };

  const clear = () => { setSelectedNodeId(null); setSendResult(null); };
  const handleClick = (_e: any, node: Node) => { if (node.type !== 'folderNode') { setSelectedNodeId(node.id); setSendResult(null); } };
  const def = (nodeId: string, key: string, val: string) => onNodeDataChange(nodeId, key, val);

  const allNodeTypes = ['apiNode', 'conditionNode', 'responseNode', 'queryNode', 'insertNode', 'updateNode', 'deleteNode'];

  return (
    <div className="w-screen h-screen relative font-sans text-[#333]">
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} onNodeDragStop={onNodeDragStop} onNodeClick={handleClick} onPaneClick={clear} fitView className="w-full h-full">
        <Controls /><MiniMap /><Background variant={BackgroundVariant.Dots} gap={12} size={1} />
      </ReactFlow>

      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 z-10 h-12 flex items-center px-5 gap-3 text-[13px]" style={{ background: '#1a1a2ee6', backdropFilter: 'blur(6px)', color: '#fff' }}>
        <span className="font-bold text-[15px]">⚡ FlowBack</span><span className="text-[#666] text-[11px]">|</span>
        <select value={targetLanguage} onChange={e => setTargetLanguage(e.target.value)} className="text-white rounded px-2.5 py-1 text-[12px] cursor-pointer" style={{ background: '#ffffff15', border: '1px solid #ffffff30' }}><option>Node.js</option><option>Java</option></select>
        <button onClick={() => setShowDbConfig(!showDbConfig)} className="text-white rounded px-3 py-1 text-[12px] font-bold cursor-pointer border-none" style={{ background: showDbConfig ? '#22c55e' : '#ffffff20' }}>🗄️ DB Config</button>
        <button onClick={() => navigate('/DB-create')} className="text-white rounded px-3 py-1 text-[12px] font-bold cursor-pointer border-none" style={{ background: '#ffffff20' }}>📐 DB Designer</button>
        <div className="flex-1" />
        <button onClick={handleGenerateBackend} className="text-white border-none rounded px-4 py-1 text-[12px] font-bold cursor-pointer" style={{ background: '#e94560' }}>🚀 Generate</button>
      </div>

      {/* Left sidebar */}
      <div className="absolute top-12 left-0 bottom-0 z-10 w-[200px] bg-white border-r border-[#e0e0e0] flex flex-col p-4 gap-1.5 overflow-auto">
        <div className="text-[10px] font-semibold text-[#999] uppercase tracking-wider mb-1">Flow</div>
        <button onClick={() => handleAdd('apiNode', { url: '', method: 'POST', headers: '{}', body: '{}' }, 'api')} style={{ background: NODE_COLORS.apiNode }} className="text-white border-none py-2 rounded-md cursor-pointer font-semibold w-full text-[13px]">📄 API Route</button>
        <button onClick={() => handleAdd('conditionNode', { field: '', operator: '===', value: '' }, 'cond')} style={{ background: NODE_COLORS.conditionNode }} className="text-white border-none py-2 rounded-md cursor-pointer font-semibold w-full text-[13px]">🔀 Condition</button>
        <button onClick={() => handleAdd('responseNode', { statusCode: '200', body: '{\n  "message": "ok"\n}' }, 'resp')} style={{ background: NODE_COLORS.responseNode }} className="text-white border-none py-2 rounded-md cursor-pointer font-semibold w-full text-[13px]">📦 Response</button>
        <div className="text-[10px] font-semibold text-[#999] uppercase tracking-wider mt-2 mb-1">Database</div>
        <button onClick={() => handleAdd('queryNode', { table: '', fields: '*', whereField: '', whereOp: '=', whereVal: '' }, 'q')} style={{ background: NODE_COLORS.queryNode }} className="text-white border-none py-2 rounded-md cursor-pointer font-semibold w-full text-[13px]">🗄️ SELECT</button>
        <button onClick={() => handleAdd('insertNode', { table: '', rows: [{ field: '', value: '' }] }, 'ins')} style={{ background: NODE_COLORS.insertNode }} className="text-white border-none py-2 rounded-md cursor-pointer font-semibold w-full text-[13px]">➕ INSERT</button>
        <button onClick={() => handleAdd('updateNode', { table: '', setField: '', setVal: '', whereField: '', whereOp: '=', whereVal: '' }, 'up')} style={{ background: NODE_COLORS.updateNode }} className="text-white border-none py-2 rounded-md cursor-pointer font-semibold w-full text-[13px]">✏️ UPDATE</button>
        <button onClick={() => handleAdd('deleteNode', { table: '', whereField: '', whereOp: '=', whereVal: '' }, 'del')} style={{ background: NODE_COLORS.deleteNode }} className="text-white border-none py-2 rounded-md cursor-pointer font-semibold w-full text-[13px]">🗑️ DELETE</button>
        <button onClick={() => handleAdd('folderNode', { folderName: prompt('Folder name:') || 'folder' }, 'folder')} className="bg-white text-[#dca400] border border-dashed border-[#dca400] py-2 rounded-md cursor-pointer font-semibold w-full text-[13px] mt-2">📁 Folder</button>
        <div className="flex-1" />
        <div className="text-[10px] text-[#aaa] leading-relaxed">{allNodeTypes.map(t => <div key={t}>{t.replace('Node', '')}: {nodes.filter(n => n.type === t).length}</div>)}<div>Edges: {edges.length}</div></div>
      </div>

      {/* DB Config panel */}
      {showDbConfig && (
        <div className="absolute top-12 left-[200px] bottom-0 z-10 w-[300px] bg-white border-r border-[#e0e0e0] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#eee] shrink-0"><span className="font-semibold text-[14px]">🗄️ Database Config</span></div>
          <div className="flex-1 overflow-y-auto px-4 py-3">
            {([['host', 'Host'], ['port', 'Port'], ['database', 'Database'], ['user', 'User'], ['password', 'Password']] as const).map(([k, label]) => (
              <div key={k} className="mb-3">
                <label className="font-semibold block mb-1 text-[12px]">{label}</label>
                <input value={dbConfig[k]} onChange={e => setDbConfig(p => ({ ...p, [k]: e.target.value }))} className="w-full px-2 py-1.5 rounded border border-[#ddd] text-[12px] box-border" type={k === 'password' ? 'password' : 'text'} />
              </div>
            ))}
            <div className="text-[11px] text-[#888] bg-[#f5f5f5] p-3 rounded">🔥 DB config จะถูกส่งไปกับ ▶ Run Flow และ 🚀 Generate</div>
          </div>
        </div>
      )}

      {/* Right sidebar */}

      {/* Right sidebar */}
      {selectedDataType && (
        <div className="absolute top-12 right-0 bottom-0 z-10 w-[360px] bg-white border-l border-[#e0e0e0] flex flex-col overflow-hidden">
          <div className="absolute top-1 right-2 z-20">
            <button onClick={handleDeleteNode}
              className="text-[#ef4444] text-[11px] cursor-pointer bg-transparent border border-[#ef4444] rounded px-2 py-0.5 hover:bg-[#ef444410]">
              🗑️ ลบ
            </button>
          </div>
          {selectedDataType === 'apiNode' && selectedApiData && (
            <><div className="px-4 py-3 border-b border-[#eee] shrink-0 flex items-center justify-between"><span className="font-semibold text-[14px]">🧪 API Tester</span><span className="text-[11px] text-[#999] truncate ml-2">{selectedApiData.path}</span></div>
            <div className="flex-1 overflow-y-auto px-4 py-3">
              <div className="flex gap-2 mb-3">
                <select value={selectedApiData.method} onChange={e => def(selectedApiData.nodeId, 'method', e.target.value)}
                  className="text-white border-none rounded px-2 py-1.5 font-bold text-[12px] cursor-pointer w-[80px] shrink-0"
                  style={{ background: METHOD_COLORS[selectedApiData.method] || '#3b82f6' }}>
                  {HTTP_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
                <input value={selectedApiData.url} onChange={e => def(selectedApiData.nodeId, 'url', e.target.value)} placeholder="https://api.example.com/endpoint" className="flex-1 px-2 py-1.5 rounded border border-[#ddd] text-[12px] box-border" />
              </div>
              <label className="font-semibold block mb-1 text-[12px]">Headers</label>
              <textarea value={selectedApiData.headers} onChange={e => def(selectedApiData.nodeId, 'headers', e.target.value)} placeholder='{ "Authorization": "Bearer ..." }' rows={2} className="w-full p-1.5 rounded border border-[#ddd] text-[12px] font-mono resize-y box-border mb-3" />
              <label className="font-semibold block mb-1 text-[12px]">Body (test input)</label>
              <textarea value={selectedApiData.body} onChange={e => def(selectedApiData.nodeId, 'body', e.target.value)} placeholder='{ "key": "value" }' rows={4} className="w-full p-1.5 rounded border border-[#ddd] text-[12px] font-mono resize-y box-border mb-3" />
              <button onClick={handleSend} disabled={sending || !selectedApiData.url} className="w-full bg-[#0070f3] text-white border-none py-2 rounded-md font-bold text-[13px] cursor-pointer mb-3" style={{ opacity: sending || !selectedApiData.url ? 0.6 : 1 }}>{sending ? '⏳' : '📤 Send'}</button>
              {sendResult && <SendResultView sendResult={sendResult} />}
            </div></>
          )}
          {selectedDataType === 'conditionNode' && <div><PanelHeader icon="🔀" title="Condition Editor" /><PanelFields fields={['field', 'operator', 'value']} placeholders={['req.body.role', '', 'admin']} data={selectedNode?.data as any} onChange={def} /></div>}
          {selectedDataType === 'responseNode' && <div><PanelHeader icon="📦" title="Response Editor" /><PanelFields fields={['statusCode', 'body']} placeholders={['200', '{ "message": "ok" }']} data={selectedNode?.data as any} onChange={def} textareas={['body']} /></div>}
          {selectedDataType === 'queryNode' && <div><PanelHeader icon="🗄️" title="SELECT Query" /><div className="px-4 py-2 text-[11px] text-[#888] bg-[#fafafa] border-b border-[#eee]">ตัวอย่าง: SELECT * FROM users WHERE email = 'a@x.com'</div><PanelFields fields={['table', 'fields', 'whereField', 'whereOp', 'whereVal']} placeholders={['ชื่อตาราง z.B. users', 'z.B. *', 'ชื่อคอลัมน์ z.B. email', '=', 'ค่าที่ต้องการ']} data={selectedNode?.data as any} onChange={def} ops={['whereOp']} /></div>}
          {selectedDataType === 'insertNode' && selectedNode && <InsertEditor data={selectedNode.data as unknown as InsertNodeData} onChange={def} />}
          {selectedDataType === 'updateNode' && <div><PanelHeader icon="✏️" title="UPDATE" /><PanelFields fields={['table', 'setField', 'setVal', 'whereField', 'whereOp', 'whereVal']} placeholders={['users', 'name', 'John', 'id', '=', '1']} data={selectedNode?.data as any} onChange={def} ops={['whereOp']} /></div>}
          {selectedDataType === 'deleteNode' && <div><PanelHeader icon="🗑️" title="DELETE" /><PanelFields fields={['table', 'whereField', 'whereOp', 'whereVal']} placeholders={['users', 'id', '=', '1']} data={selectedNode?.data as any} onChange={def} ops={['whereOp']} /></div>}
        </div>
      )}
    </div>
  );
}

// ─── Panel helpers ─────────────────────────────────────
function PanelHeader({ icon, title }: any) { return <div className="px-4 py-3 border-b border-[#eee] shrink-0"><span className="font-semibold text-[14px]">{icon} {title}</span></div>; }

function PanelFields({ fields, placeholders, data, onChange, textareas, ops }: any) {
  if (!data) return null;
  const nodeId = data.nodeId;
  return <div className="flex-1 overflow-y-auto px-4 py-3">{
    fields.map((f: string, i: number) => {
      const label = f.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
      return <div key={f} className="mb-3"><label className="font-semibold block mb-1 text-[12px]">{label}</label>
        {textareas?.includes(f)
          ? <textarea value={data[f] || ''} onChange={e => onChange(nodeId, f, e.target.value)} placeholder={placeholders[i]} rows={4} className="w-full p-1.5 rounded border border-[#ddd] text-[12px] font-mono resize-y box-border" />
          : ops?.includes(f)
          ? <select value={data[f] || '='} onChange={e => onChange(nodeId, f, e.target.value)} className="w-full px-2 py-1.5 rounded border border-[#ddd] text-[12px] bg-white">{DB_OPS.map(o => <option key={o} value={o}>{o}</option>)}</select>
          : <input value={data[f] || ''} onChange={e => onChange(nodeId, f, e.target.value)} placeholder={placeholders[i]} className="w-full px-2 py-1.5 rounded border border-[#ddd] text-[12px] box-border" />}
      </div>;
    })
  }</div>;
}

function SendResultView({ sendResult }: { sendResult: SendResult }) {
  return <div className="mt-3.5">
    <div className="flex items-center gap-2 mb-1.5 font-bold text-[13px]" style={{ color: sendResult.status >= 200 && sendResult.status < 300 ? '#28a745' : '#e74c3c' }}><span>{sendResult.status} {sendResult.statusText}</span><span className="text-[10px] text-[#999] font-normal">{sendResult.time}ms</span></div>
    <label className="font-semibold block mb-0.5 text-[11px]">Headers</label>
    <pre className="bg-[#f5f5f5] p-1.5 rounded text-[10px] font-mono whitespace-pre-wrap break-words mb-2.5 max-h-[120px] overflow-y-auto">{sendResult.headers || '(none)'}</pre>
    <label className="font-semibold block mb-0.5 text-[11px]">Body</label>
    <pre className="bg-[#1e1e1e] text-[#d4d4d4] p-2 rounded text-[10px] font-mono whitespace-pre-wrap break-words max-h-[260px] overflow-y-auto m-0">{(() => { try { return JSON.stringify(JSON.parse(sendResult.body), null, 2); } catch { return sendResult.body; } })()}</pre>
  </div>;
}

function InsertEditor({ data, onChange }: { data: InsertNodeData; onChange: (id: string, f: string, v: string) => void }) {
  if (!Array.isArray(data.rows)) { data.rows = [{ field: '', value: '' }]; (data as any).values = undefined; }
  const rows = data.rows;
  const setRows = (r: InsertRow[]) => onChange(data.nodeId, 'rows', r as any);
  return <div><PanelHeader icon="➕" title="INSERT" />
    <div className="px-4 py-3 border-b border-[#eee] bg-[#fafafa]">
      <label className="font-semibold block mb-1 text-[12px]">Table</label>
      <input value={data.table} onChange={e => onChange(data.nodeId, 'table', e.target.value)} placeholder="users" className="w-full px-2 py-1.5 rounded border border-[#ddd] text-[12px] box-border" />
    </div>
    <div className="flex-1 overflow-y-auto px-4 py-3">
      <div className="font-semibold text-[12px] mb-2">Columns / Values</div>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-1 mb-1.5 items-center">
          <input value={r.field} onChange={e => { const c = [...rows]; c[i].field = e.target.value; setRows(c); }}
            placeholder="column name" className="flex-1 px-2 py-1.5 rounded border border-[#ddd] text-[12px] font-mono box-border" />
          <span className="text-[#888] text-[12px]">=</span>
          <input value={r.value} onChange={e => { const c = [...rows]; c[i].value = e.target.value; setRows(c); }}
            placeholder="value" className="flex-1 px-2 py-1.5 rounded border border-[#ddd] text-[12px] box-border" />
          <button onClick={() => setRows(rows.filter((_, j) => j !== i))} className="text-[#ef4444] bg-transparent border-none cursor-pointer text-[14px] px-1">✕</button>
        </div>
      ))}
      <button onClick={() => setRows([...rows, { field: '', value: '' }])}
        className="text-[#0284c7] bg-transparent border border-dashed border-[#0284c7] rounded px-3 py-1.5 text-[12px] cursor-pointer w-full mt-1">➕ Add Row</button>
    </div>
  </div>;
}
