import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RouterOutputs } from "@/trpc";
import { api } from "@/trpc/react";
import SectionWrapper from "../sectionWrapper";

const GOOGLE_CHAT_WEBHOOK_URL_PATTERN = "https://chat.googleapis.com/";

const isValidGoogleChatWebhookUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && value.startsWith(GOOGLE_CHAT_WEBHOOK_URL_PATTERN);
  } catch {
    return false;
  }
};

const GoogleChatSetting = ({ mailbox }: { mailbox: RouterOutputs["mailbox"]["get"] }) => {
  const inputId = useId();
  const utils = api.useUtils();
  const [webhookUrl, setWebhookUrl] = useState(mailbox.googleChatWebhookUrl ?? "");
  const [isSaving, setIsSaving] = useState(false);

  const { mutate: update } = api.mailbox.update.useMutation({
    onSuccess: () => {
      utils.mailbox.get.invalidate();
      toast.success("Google Chat webhook URL updated");
      setIsSaving(false);
    },
    onError: (error) => {
      toast.error("Error updating Google Chat settings", { description: error.message });
      setIsSaving(false);
    },
  });

  useEffect(() => {
    setWebhookUrl(mailbox.googleChatWebhookUrl ?? "");
  }, [mailbox.googleChatWebhookUrl]);

  const handleSave = () => {
    if (webhookUrl && !isValidGoogleChatWebhookUrl(webhookUrl)) {
      toast.error("Invalid webhook URL. Must be a Google Chat webhook URL starting with https://chat.googleapis.com/");
      return;
    }
    setIsSaving(true);
    update({ googleChatWebhookUrl: webhookUrl || null });
  };

  const handleDisconnect = () => {
    setWebhookUrl("");
    update({ googleChatWebhookUrl: null });
  };

  const isConnected = !!mailbox.googleChatWebhookUrl;

  return (
    <SectionWrapper
      title="Google Chat Integration"
      description="Send daily reports, weekly summaries, and knowledge bank suggestions to a Google Chat space via webhooks."
    >
      <div className="grid gap-3">
        <div className="grid gap-1">
          <Label htmlFor={inputId}>Webhook URL</Label>
          <Input
            id={inputId}
            type="url"
            placeholder="https://chat.googleapis.com/v1/spaces/..."
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
          />
          <p className="text-sm text-muted-foreground">
            Create a webhook in your Google Chat space settings and paste the URL here.
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? "Saving..." : isConnected ? "Update" : "Connect"}
          </Button>
          {isConnected && (
            <Button variant="destructive_outlined" onClick={handleDisconnect}>
              Disconnect
            </Button>
          )}
        </div>
      </div>
    </SectionWrapper>
  );
};

export default GoogleChatSetting;
