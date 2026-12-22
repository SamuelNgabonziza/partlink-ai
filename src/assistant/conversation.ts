import type { AssistantAction, AssistantInput, AssistantResult } from "./contracts.ts";

type Answer = Pick<AssistantResult, "label" | "summary" | "actions" | "conversation" | "followUp">;
const link = (label: string, href: string): AssistantAction => ({ kind: "repair-workspace", label, href, confirmation: false });

export function guideConversation(input: AssistantInput, signedIn: boolean, role?: "supplier" | "technician"): Answer | undefined {
  if (input.task || input.estimate || input.requestId) return;
  const text = input.message.toLowerCase();

  if (/^(?:hey|hi|hello|hiya|good (?:morning|afternoon|evening))[!.?]*$/.test(text.trim())) {
    return { label: "Welcome to PartLink AI",
      summary: "Hi! I can help you find parts and equipment, understand compatibility evidence, or find your way around PartLink.",
      followUp: "What would you like help with?", actions: role === "supplier"
        ? [link("Manage inventory", "/account/supplier/inventory"), link("Import a catalogue", "/account/catalogue")]
        : role === "technician" ? [link("Identify a component", "/account/workspace#repair/identify")]
          : [link("Browse marketplace", "/supplier-offers")] };
  }
  if (/^(?:thanks|thank you|cheers)[!.?]*$/.test(text.trim())) {
    return { label: "You're welcome", summary: "You're welcome. Ask if you'd like help with the next step.", actions: [] };
  }
  if (/\b(?:what can you (?:do|help with)|what can partlink(?: ai)? (?:do|help me do)|what is partlink(?: ai)?|how (?:does|do i use) partlink|help me use partlink)\b/.test(text)) {
    return { label: "Using PartLink", summary: "Browse published supplier offers, identify a device or component, check reviewed compatibility evidence, and prepare a repair estimate. Signed-in users can also manage private catalogue records and use the quotation and order views available to their account.",
      actions: [link("Browse marketplace", "/supplier-offers"), link("Open repair workspace", signedIn ? "/account/workspace" : "/guest")] };
  }
  const accountLink = (label: string, href: string) => signedIn ? link(label, href) : link("Sign in to continue", "/auth/sign-in");

  if (/\b(?:upload|import|paste|csv|map columns|rejected)\b/.test(text) && /\b(?:catalog(?:ue)?|csv|component list|parts list)\b/.test(text)) {
    return {
      label: "Import your parts list",
      summary: "Open your private catalogue. Upload a CSV or paste a parts list, preview the field mapping, then review the rows and confirm the source and permission before saving. Check any field or duplicate warnings in the preview. Saved rows stay private.",
      actions: [accountLink("Open private catalogue", "/account/catalogue")],
    };
  }
  const help = /\b(?:how (?:do|can|to)|where (?:do|can)|help me|what is|status|pending)\b/.test(text);
  if (help && /\b(?:order|orders|delivery status|track my delivery)\b/.test(text)) {
    return { label: "Find your orders", summary: "Open Orders to view progress, reservation and fulfilment information for orders you participate in. Open an order to see its current status and any actions available to you.", actions: [accountLink("Open orders", "/account/orders")] };
  }
  if (help && /\b(?:quote|quotes|quotation|quotations)\b/.test(text) && /\b(?:request|supplier|track|accept|revise)\b/.test(text)) {
    return { label: "Request a supplier quotation", summary: "Find a published offer, open it and choose Request a supplier quotation when available. Review your private draft and explicitly approve sharing it with the supplier. Check replies and revisions in Quotations.", actions: [link("Find published offers", "/supplier-offers"), accountLink("Open quotations", "/account/quotations")] };
  }
  if (help && /\b(?:register|verification|verified|business profile)\b/.test(text) && /\bsupplier\b/.test(text)) {
    return { label: "Set up your supplier business", summary: "Open your supplier business profile and complete the business details. The page shows your verification status and any available actions. Only eligible verified suppliers can publish offers.", actions: [accountLink("Open supplier profile", "/account/supplier")] };
  }
  if (/\b(?:marketplace|where (?:can i |to )?(?:buy|source)|who (?:sells|stocks)|published offers)\b/.test(text)) {
    return { label: "Find published supplier offers", summary: "Search published offers by exact part number or device model. Prices and availability come from suppliers. Check fit separately using reviewed evidence before buying.", actions: [link("Search supplier offers", "/supplier-offers")] };
  }

  const active = input.conversation?.topic === "keyboard-fault";
  const usb = /\b(?:usb|external|wired)\b/.test(text);
  const builtIn = /\b(?:built[ -]in|internal|integrated|laptop.s own)\b/.test(text);
  const newKeyboardFault = /\b(?:keyboard|keys)\b/.test(text) && /\b(?:not|stopped|fail\w*|unresponsive|dead|broken|won.t|doesn.t|some keys)\b/.test(text);
  const answersQuestion = usb || builtIn || /^(?:yes|no|both|one|all|some|none|not sure|i don.t know)\b/.test(text);
  if (!newKeyboardFault && !(active && answersQuestion)) return;

  const keyboard = usb && !builtIn ? "external" : builtIn && !usb ? "built-in" : active ? input.conversation?.keyboard : undefined;
  const conversation = { topic: "keyboard-fault" as const, ...(keyboard ? { keyboard } : {}) };
  const actions = [link("Identify the device", signedIn ? "/account/workspace#repair/identify" : "/guest#repair/identify")];
  if (active && keyboard === "external" && input.conversation?.keyboard === "external" && /^(?:yes|no)\b/.test(text)) {
    const works = /^yes\b/.test(text);
    return { label: "Use the USB test result", summary: works
      ? "Since the keyboard responded in the other test, check the original port or connection before replacing the keyboard."
      : "Since it did not respond in the other test, check the cable and compare with a known-working keyboard. The cause is still unconfirmed.",
      conversation, actions };
  }
  if (keyboard === "external") {
    return { label: "Check the external keyboard", summary: "Since the keyboard is external, first reconnect it directly to the computer and try another USB port. If possible, try the keyboard on another device before looking for a replacement.",
      followUp: "Does the keyboard respond when connected to a different USB port or device?", conversation, actions };
  }
  if (keyboard === "built-in") {
    return { label: "Check the built-in keyboard", summary: "Since it is the built-in keyboard, test in another app and note which keys fail. A separate keyboard can help isolate the issue. Confirm the laptop model before evaluating a replacement.",
      followUp: "Do all the built-in keys fail, or only certain keys?", conversation, actions };
  }
  return { label: "Clarify the keyboard problem", summary: "Which keyboard stopped responding affects what to check before buying a part.",
    followUp: "Is the affected keyboard built into the laptop, or is it an external USB keyboard?", conversation, actions };
}
