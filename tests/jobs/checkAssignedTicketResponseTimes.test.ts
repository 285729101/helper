import { conversationFactory } from "@tests/support/factories/conversations";
import { userFactory } from "@tests/support/factories/users";
import { subDays, subHours } from "date-fns";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkAssignedTicketResponseTimes } from "@/jobs/checkAssignedTicketResponseTimes";
import { postGoogleChatMessage } from "@/lib/googleChat/client";
import { getSlackUsersByEmail, postSlackMessage } from "@/lib/slack/client";

vi.mock("@/lib/slack/client", () => ({
  postSlackMessage: vi.fn(),
  getSlackUsersByEmail: vi.fn(),
}));

vi.mock("@/lib/googleChat/client", async (importOriginal) => ({
  ...(await importOriginal()),
  postGoogleChatMessage: vi.fn(),
}));

vi.mock("@/lib/data/user", async (importOriginal) => ({
  ...(await importOriginal()),
  getClerkUserList: vi.fn(),
}));

describe("checkAssignedTicketResponseTimes", () => {
  const now = new Date("2024-01-15T10:00:00Z");

  beforeEach(() => {
    vi.clearAllMocks();
    vi.setSystemTime(now);
  });

  it("sends a Slack alert for overdue assigned tickets", async () => {
    const { user } = await userFactory.createRootUser({
      mailboxOverrides: {
        slackBotToken: "valid-token",
        slackAlertChannel: "channel-id",
        preferences: {},
      },
    });

    const overdueDate = subDays(now, 2);
    await conversationFactory.create({
      assignedToId: user.id,
      lastUserEmailCreatedAt: overdueDate,
      status: "open",
    });

    vi.mocked(getSlackUsersByEmail).mockResolvedValue(new Map([[user.email!, "SLACK123"]]));

    await checkAssignedTicketResponseTimes(now);

    expect(postSlackMessage).toHaveBeenCalledWith(
      "valid-token",
      expect.objectContaining({
        channel: "channel-id",
        text: expect.stringContaining("Assigned Ticket Response Time Alert"),
        blocks: expect.arrayContaining([
          expect.objectContaining({
            type: "section",
            text: expect.objectContaining({
              type: "mrkdwn",
              text: expect.stringContaining("assigned tickets have been waiting over 24 hours without a response"),
            }),
          }),
        ]),
      }),
    );
  });

  it("does not send a Slack alert for non-overdue assigned tickets", async () => {
    const { user } = await userFactory.createRootUser({
      mailboxOverrides: {
        slackBotToken: "valid-token",
        slackAlertChannel: "channel-id",
        preferences: {},
      },
    });

    const recentDate = subHours(now, 12); // Only 12 hours ago, under the 24 hour threshold
    await conversationFactory.create({
      assignedToId: user.id,
      lastUserEmailCreatedAt: recentDate,
      status: "open",
    });

    vi.mocked(getSlackUsersByEmail).mockResolvedValue(new Map([[user.email!, "SLACK123"]]));

    await checkAssignedTicketResponseTimes(now);

    expect(postSlackMessage).not.toHaveBeenCalled();
  });

  it("does not send a Slack alert when notifications are disabled", async () => {
    const { user } = await userFactory.createRootUser({
      mailboxOverrides: {
        slackBotToken: "valid-token",
        slackAlertChannel: "channel-id",
        preferences: {
          disableTicketResponseTimeAlerts: true,
        },
      },
    });

    const overdueDate = subDays(now, 2);
    await conversationFactory.create({
      assignedToId: user.id,
      lastUserEmailCreatedAt: overdueDate,
      status: "open",
    });

    vi.mocked(getSlackUsersByEmail).mockResolvedValue(new Map([[user.email!, "SLACK123"]]));

    await checkAssignedTicketResponseTimes();

    expect(postSlackMessage).not.toHaveBeenCalled();
  });

  it("sends a Google Chat alert for overdue assigned tickets", async () => {
    const { user } = await userFactory.createRootUser({
      mailboxOverrides: {
        slackBotToken: null,
        slackAlertChannel: null,
        googleChatWebhookUrl: "https://chat.googleapis.com/v1/spaces/test/messages?key=key&token=token",
        preferences: {},
      },
    });

    const overdueDate = subDays(now, 2);
    await conversationFactory.create({
      assignedToId: user.id,
      lastUserEmailCreatedAt: overdueDate,
      status: "open",
    });

    await checkAssignedTicketResponseTimes(now);

    expect(postSlackMessage).not.toHaveBeenCalled();
    expect(postGoogleChatMessage).toHaveBeenCalledWith(
      "https://chat.googleapis.com/v1/spaces/test/messages?key=key&token=token",
      expect.objectContaining({
        cardsV2: expect.arrayContaining([
          expect.objectContaining({
            cardId: "assigned-ticket-alert",
            card: expect.objectContaining({
              header: expect.objectContaining({
                title: expect.stringContaining("Assigned Ticket Response Time Alert"),
              }),
            }),
          }),
        ]),
      }),
    );
  });
});
