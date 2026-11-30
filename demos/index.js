import { clearDemo } from "./ui.js";
import { crm, parser, accounting } from "./workspaces.js";
import { assistant, bot, website, automation } from "./experiences.js";

const demos = new Map([
  ["crm-integration", crm], ["ai-assistant", assistant], ["telegram-bot", bot],
  ["marketplace-parser", parser], ["ai-1c", accounting], ["website", website], ["other", automation]
]);

export { clearDemo };

export function mountDemo(id, root, signal, options) {
  demos.get(id)?.(root, signal, options);
}
