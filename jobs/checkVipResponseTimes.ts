import { KnownBlock } from "@slack/web-api";
import { and, desc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { getBaseUrl } from "@/components/constants";
import { db } from "@/db/client";
import { conversations, mailboxes, platformCustomers } from "@/db/schema";
import { formatDuration } from "@/jobs/checkAssignedTicketResponseTimes";
import { buildCardV2Message, postGoogleChatMessage, textWidget } from "@/lib/googleChat/client";
import { postSlackMessage } from "@/lib/slack/client";

export const checkVipResponseTimes = async () => {
  const mailboxesList = await db.query.mailboxes.findMany({
    where: and(
      isNotNull(mailboxes.vipThreshold),
      isNotNull(mailboxes.vipExpectedResponseHours),
      or(
        and(isNotNull(mailboxes.vipChannelId), isNotNull(mailboxes.slackBotToken)),
        isNotNull(mailboxes.googleChatWebhookUrl),
      ),
    ),
  });

  if (!mailboxesList.length) return;

  for (const mailbox of mailboxesList) {
    const overdueVipConversations = await db
      .select({
        name: platformCustomers.name,
        subject: conversations.subject,
        slug: conversations.slug,
        lastUserEmailCreatedAt: conversations.lastUserEmailCreatedAt,
      })
      .from(conversations)
      .innerJoin(platformCustomers, eq(conversations.emailFrom, platformCustomers.email))
      .where(
        and(
          isNull(conversations.assignedToId),
          isNull(conversations.mergedIntoId),
          eq(conversations.status, "open"),
          gt(
            sql`EXTRACT(EPOCH FROM (NOW() - ${conversations.lastUserEmailCreatedAt})) / 3600`,
            mailbox.vipExpectedResponseHours!,
          ),
          gt(sql`CAST(${platformCustomers.value} AS INTEGER)`, (mailbox.vipThreshold ?? 0) * 100),
        ),
      )
      .orderBy(desc(conversations.lastUserEmailCreatedAt));

    if (!overdueVipConversations.length) continue;

    const hasSlack = !!(mailbox.slackBotToken && mailbox.vipChannelId);
    const hasGoogleChat = !!mailbox.googleChatWebhookUrl;

    const vipCount = overdueVipConversations.length;
    const vipLabel = vipCount === 1 ? "VIP" : "VIPs";
    const vipVerb = vipCount === 1 ? "has" : "have";
    const hoursLabel = mailbox.vipExpectedResponseHours === 1 ? "hour" : "hours";

    if (hasSlack) {
      const blocks: KnownBlock[] = [
        {
          type: "section" as const,
          text: {
            type: "mrkdwn",
            text: [
              `🚨 *${vipCount} ${vipLabel} ${vipVerb} been waiting over ${
                mailbox.vipExpectedResponseHours ?? 0
              } ${hoursLabel}*\n`,
              ...overdueVipConversations
                .slice(0, 10)
                .map(
                  (conversation) =>
                    `• <${getBaseUrl()}/conversations?id=${conversation.slug}|${conversation.subject?.replace(/\|<>/g, "") ?? "No subject"}> (${conversation.name}, ${formatDuration(conversation.lastUserEmailCreatedAt!)} since last reply)`,
                ),
              ...(vipCount > 10 ? [`(and ${vipCount - 10} more)`] : []),
            ].join("\n"),
          },
        },
      ];

      await postSlackMessage(mailbox.slackBotToken!, {
        channel: mailbox.vipChannelId!,
        text: `VIP Response Time Alert for ${mailbox.name}`,
        blocks,
      });
    }

    if (hasGoogleChat) {
      const ticketLines = overdueVipConversations.slice(0, 10).map(
        (conversation) =>
          `- <a href="${getBaseUrl()}/conversations?id=${conversation.slug}">${conversation.subject?.replace(/\|<>/g, "") ?? "No subject"}</a> (${conversation.name}, ${formatDuration(conversation.lastUserEmailCreatedAt!)} since last reply)`,
      );
      if (vipCount > 10) {
        ticketLines.push(`(and ${vipCount - 10} more)`);
      }

      const cardMessage = buildCardV2Message({
        cardId: "vip-response-alert",
        title: `VIP Response Time Alert`,
        subtitle: mailbox.name,
        sections: [
          {
            widgets: [
              textWidget(`<b>${vipCount} ${vipLabel} ${vipVerb} been waiting over ${mailbox.vipExpectedResponseHours ?? 0} ${hoursLabel}</b>`),
              textWidget(ticketLines.join("\n")),
            ],
          },
        ],
      });

      await postGoogleChatMessage(mailbox.googleChatWebhookUrl!, cardMessage);
    }
  }

  return { success: true };
};
