export type ColumnDef = { name: string; type: string; nullable: boolean; primaryKey: boolean; autoIncrement: boolean; defaultValue?: string; };
export type TableDef = { name: string; columns: ColumnDef[]; initialData?: Record<string, any>[]; };
