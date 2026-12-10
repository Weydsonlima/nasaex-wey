import { inngest } from "@/inngest/client";
import { createNotification } from "@/features/admin/lib/notification-service";
import {
  CHECKLIST_SKIP_MESSAGES,
  sendChecklistToGroup,
} from "@/features/checklist-broadcast/lib/send-checklist";
import {
  CHECKLIST_SEND_REQUESTED_EVENT,
  type ChecklistSendRequestedData,
} from "@/features/checklist-broadcast/lib/events";

export const checklistSendRequested = inngest.createFunction(
  { id: "checklist-broadcast-send-requested", retries: 1 },
  { event: CHECKLIST_SEND_REQUESTED_EVENT },
  async ({ event, step }) => {
    const payload = event.data as ChecklistSendRequestedData;

    const result = await step.run("send-checklist", () =>
      sendChecklistToGroup({
        actionId: payload.actionId,
        organizationId: payload.organizationId,
        trigger: "MANUAL",
      }),
    );

    if (result.status === "skipped") {
      await step.run("notify-skip", () =>
        createNotification({
          userId: payload.requestedByUserId,
          organizationId: payload.organizationId,
          type: "CUSTOM",
          appKey: "explorer",
          title: "Checklist não enviado",
          body: CHECKLIST_SKIP_MESSAGES[result.reason],
          metadata: { kind: "checklist_broadcast", actionId: payload.actionId },
        }),
      );
    }

    return result;
  },
);
