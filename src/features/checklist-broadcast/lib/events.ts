export const CHECKLIST_SEND_REQUESTED_EVENT =
  "checklist-broadcast/send.requested";

export interface ChecklistSendRequestedData {
  actionId: string;
  organizationId: string;
  requestedByUserId: string;
}
