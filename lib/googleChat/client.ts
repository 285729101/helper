import { captureExceptionAndLog } from "@/lib/shared/sentry";

/**
 * Google Chat Card V2 message types.
 * @see https://developers.google.com/workspace/chat/api/reference/rest/v1/cards
 */

type CardHeader = {
  title: string;
  subtitle?: string;
  imageUrl?: string;
  imageType?: "CIRCLE" | "SQUARE";
};

type TextParagraph = {
  textParagraph: {
    text: string;
  };
};

type ButtonWidget = {
  buttonList: {
    buttons: Array<{
      text: string;
      onClick: {
        openLink: {
          url: string;
        };
      };
    }>;
  };
};

type Divider = {
  divider: Record<string, never>;
};

type DecoratedText = {
  decoratedText: {
    topLabel?: string;
    text: string;
    bottomLabel?: string;
    startIcon?: {
      knownIcon: string;
    };
  };
};

type Widget = TextParagraph | ButtonWidget | Divider | DecoratedText;

type CardSection = {
  header?: string;
  widgets: Widget[];
  collapsible?: boolean;
};

type CardV2 = {
  header?: CardHeader;
  sections: CardSection[];
};

export type GoogleChatMessage = {
  text?: string;
  cardsV2?: Array<{
    cardId: string;
    card: CardV2;
  }>;
};

/**
 * Send a message to a Google Chat space via webhook.
 * Supports both plain text and Card V2 format.
 */
export async function postGoogleChatMessage(webhookUrl: string, message: GoogleChatMessage): Promise<void> {
  if (!webhookUrl) return;

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify(message),
    });

    if (!response.ok) {
      throw new Error(`Google Chat webhook failed with status ${response.status}: ${await response.text()}`);
    }
  } catch (error) {
    captureExceptionAndLog(error);
  }
}

/**
 * Helper to build a Google Chat Card V2 message for daily/weekly reports and alerts.
 */
export function buildCardV2Message({
  cardId,
  title,
  subtitle,
  sections,
}: {
  cardId: string;
  title: string;
  subtitle?: string;
  sections: CardSection[];
}): GoogleChatMessage {
  return {
    cardsV2: [
      {
        cardId,
        card: {
          header: {
            title,
            subtitle,
          },
          sections,
        },
      },
    ],
  };
}

/**
 * Helper to build a simple text widget for a Card V2 section.
 */
export function textWidget(text: string): TextParagraph {
  return {
    textParagraph: { text },
  };
}

/**
 * Helper to build a button widget that opens a link.
 */
export function buttonWidget(text: string, url: string): ButtonWidget {
  return {
    buttonList: {
      buttons: [
        {
          text,
          onClick: { openLink: { url } },
        },
      ],
    },
  };
}

/**
 * Helper to build a divider widget.
 */
export function dividerWidget(): Divider {
  return { divider: {} };
}

/**
 * Helper to build a decorated text widget with an optional icon.
 */
export function decoratedTextWidget(text: string, topLabel?: string, icon?: string): DecoratedText {
  return {
    decoratedText: {
      ...(topLabel ? { topLabel } : {}),
      text,
      ...(icon ? { startIcon: { knownIcon: icon } } : {}),
    },
  };
}
