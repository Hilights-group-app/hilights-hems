export type MaintenanceReceiptRequest = {
  id: string; list_id: string; display_name: string; serial_number: string | null;
  quantity: number; received_quantity: number; tested_quantity: number; status: string;
};
export function maintenanceReceiptCounts(request: MaintenanceReceiptRequest) {
  const {quantity: total, received_quantity: received, tested_quantity: tested} = request;
  if (![total, received, tested].every(Number.isSafeInteger) || total < 1 || tested < 0 || received < tested || total < received)
    throw new Error("Repair quantities could not be checked. Refresh the list.");
  return {total, received, tested, atRepair: total-received, awaitingTest: received-tested};
}
export function maintenanceReceiptAmount(request: MaintenanceReceiptRequest, input: string) {
  const counts=maintenanceReceiptCounts(request),text=input.trim();
  if (!['sent','received'].includes(request.status) || counts.atRepair<1) throw new Error("No equipment remains at the repair company.");
  const amount=/^[1-9]\d*$/.test(text)?Number(text):NaN;
  if (!Number.isSafeInteger(amount) || amount<1 || amount>counts.atRepair)
    throw new Error(`Enter a whole quantity from 1 to ${counts.atRepair}.`);
  return amount;
}
export type MaintenanceReceiptPayload = {
  p_request_id: string; p_quantity: number; p_expected_received: number;
  p_expected_tested: number; p_receipt_id: string;
};
export function maintenanceReceiptPayload(request: MaintenanceReceiptRequest,input: string,receiptId: string):MaintenanceReceiptPayload {
  return {p_request_id:request.id,p_quantity:maintenanceReceiptAmount(request,input),
    p_expected_received:request.received_quantity,p_expected_tested:request.tested_quantity,p_receipt_id:receiptId};
}
export function confirmMaintenanceReceipt(value: unknown,payload: MaintenanceReceiptPayload,request: MaintenanceReceiptRequest,branch: string) {
  const result=value as Record<string,unknown>|null;
  if(!result || result.version!==1 || result.receipt_id!==payload.p_receipt_id || result.request_id!==payload.p_request_id
    || result.list_id!==request.list_id || result.branch!==branch || result.quantity!==payload.p_quantity
    || result.received_quantity!==payload.p_expected_received+payload.p_quantity
    || result.tested_quantity!==payload.p_expected_tested
    || result.outstanding_quantity!==request.quantity-payload.p_expected_received-payload.p_quantity || result.status!=='received')
    throw new Error("The receipt result could not be confirmed.");
  return result;
}
export function maintenanceTestPayload(request:Pick<MaintenanceReceiptRequest,'id'|'received_quantity'|'tested_quantity'>) {
  if(!Number.isSafeInteger(request.received_quantity)||!Number.isSafeInteger(request.tested_quantity)
    ||request.tested_quantity<0||request.received_quantity<=request.tested_quantity)throw new Error("No received quantity is awaiting testing.");
  return {p_request_id:request.id,p_expected_received:request.received_quantity,p_expected_tested:request.tested_quantity};
}
