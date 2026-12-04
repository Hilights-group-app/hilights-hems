export type MaintenanceChoice = {
  record_id: string;
  available_quantity: number;
  maintenance_quantity: number;
  selectable_quantity: number;
};

export type MaintenanceScope = {
  listId: string;
  recordType: "unit" | "matrix_model" | "matrix_row";
  recordId?: string | null;
  parentId?: string | null;
};

export function maintenanceScopeKey(scope: MaintenanceScope, owner: string) {
  return JSON.stringify([owner, scope.listId, scope.recordType, scope.recordId || null, scope.parentId || null]);
}

// A missing migration, malformed result or response for a previous selection
// must never turn into optimistic maintenance capacity.
export function readMaintenanceChoices(data: unknown, scope: MaintenanceScope) {
  const value = data as Record<string, unknown> | null;
  if (!value || value.version !== 1 || value.list_id !== scope.listId || value.record_type !== scope.recordType
    || value.record_id !== (scope.recordId || null) || value.parent_record_id !== (scope.parentId || null)
    || !Array.isArray(value.rows)) throw new Error("Invalid maintenance stock response.");
  const choices = new Map<string, MaintenanceChoice>();
  for (const row of value.rows) {
    if (!row || typeof row.record_id !== "string" || !row.record_id || choices.has(row.record_id)
      || (scope.recordId && row.record_id !== scope.recordId)) throw new Error("Invalid maintenance stock record.");
    const counts = [row.available_quantity, row.maintenance_quantity, row.selectable_quantity];
    if (counts.some(count => !Number.isSafeInteger(count) || count < 0)
      || counts[0] + counts[1] !== counts[2]
      || (scope.recordType === "unit" && counts[2] > 1)) throw new Error("Invalid maintenance stock quantity.");
    choices.set(row.record_id, {record_id: row.record_id, available_quantity: counts[0],
      maintenance_quantity: counts[1], selectable_quantity: counts[2]});
  }
  return choices;
}
