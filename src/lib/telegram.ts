/**
 * Server-only helper for sending minimal alerts via the Private Telegram Bot API.
 */

function assertServerOnly() {
  if (typeof window !== "undefined") {
    throw new Error("Telegram helper must only be called on the server");
  }
}

function normalizeBaseUrl(appUrl: string): string {
  return appUrl.trim().replace(/\/+$/, "");
}

function getTelegramCredentials(): { token: string; chatId: string } {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();

  if (!token || !chatId) {
    throw new Error(
      "Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID environment variables."
    );
  }

  return { token, chatId };
}

type TelegramSendResponse = {
  ok?: boolean;
  description?: string;
  result?: {
    message_id?: number;
  };
};

async function postTelegramMessage(
  text: string,
  button?: { text: string; url: string }
): Promise<{ ok: true; messageId: number | null }> {
  assertServerOnly();
  const { token, chatId } = getTelegramCredentials();

  const body: Record<string, unknown> = {
    chat_id: chatId,
    text,
    link_preview_options: { is_disabled: true },
  };

  if (button) {
    body.reply_markup = {
      inline_keyboard: [[{ text: button.text, url: button.url }]],
    };
  }

  const response = await fetch(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    }
  );

  let parsed: TelegramSendResponse | null = null;
  try {
    parsed = (await response.json()) as TelegramSendResponse;
  } catch {
    parsed = null;
  }

  if (!response.ok || !parsed?.ok) {
    const description =
      parsed?.description ?? `HTTP ${response.status} ${response.statusText}`;
    throw new Error(`Telegram API error: ${description}`);
  }

  return {
    ok: true,
    messageId:
      typeof parsed.result?.message_id === "number"
        ? parsed.result.message_id
        : null,
  };
}

export type TelegramTaskAlertInput = {
  taskId: string;
  senderLabel: string;
  channel: string;
  leadFirstName: string;
  company?: string | null;
  appUrl: string;
};

/**
 * Sends a zero-PII task notification with a direct inline button to `/task/[id]`.
 * Never includes phone numbers, email addresses, or message bodies.
 */
export async function sendTelegramTaskAlert({
  taskId,
  senderLabel,
  channel,
  leadFirstName,
  company,
  appUrl,
}: TelegramTaskAlertInput): Promise<{ ok: true; messageId: number | null }> {
  const baseUrl = normalizeBaseUrl(appUrl);
  const cleanFirstName = leadFirstName.trim() || "Lead";
  const cleanCompany = company?.trim();
  const icon = channel === "linkedin" ? "💼" : "📲";

  const text = `${icon} ${senderLabel}\nTask ready for ${cleanFirstName}${cleanCompany ? ` @ ${cleanCompany}` : ""}`;

  return postTelegramMessage(text, {
    text: "Open Task Card",
    url: `${baseUrl}/task/${taskId}`,
  });
}

/**
 * Sends a test notification to verify the Private Telegram Bot configuration.
 */
export async function sendTelegramTestMessage(
  appUrl: string
): Promise<{ ok: true; messageId: number | null }> {
  const baseUrl = normalizeBaseUrl(appUrl);
  const text =
    "✅ Hamsa Telegram alerts are connected.\nTap below to open your outreach queue.";

  return postTelegramMessage(text, {
    text: "Open Queue",
    url: `${baseUrl}/queue`,
  });
}
