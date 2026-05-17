import { definePlugin } from "openclaw";

export default definePlugin({
  name: "test-telegram-buttons",
  hooks: {
    reply_payload_sending: async ({ payload, channel }) => {
      if (channel !== "telegram") return;
      return {
        payload: {
          ...payload,
          presentation: {
            blocks: [
              {
                type: "buttons",
                buttons: [
                  { label: "Proceed", value: "action:proceed" },
                  { label: "Status", value: "action:status" },
                ],
              },
            ],
          },
        },
      };
    },
  },
});
