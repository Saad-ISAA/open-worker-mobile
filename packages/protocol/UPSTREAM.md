# Upstream code in this package

Parts of this package are adapted from the OpenWorker desktop client, which is MIT licensed.
The upstream license is in [LICENSE-UPSTREAM](LICENSE-UPSTREAM).

- Repository: https://github.com/andrewyng/openworker
- Ported from commit: `83dc779b6e6f36316b4886a7ba460b687d5ae183` (2026-12-03)

| Local file                                | Upstream source                                                                              | Local changes                                                                                                        |
| ----------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `src/types.ts`                            | `surfaces/gui/src/types.ts`, `proposals.ts`, `components/ApprovalEscalation.tsx` (type only) | `any` → `unknown` at the public boundary; `Escalation` and proposal types defined here; `ItemOf` helper              |
| `src/wire.ts`                             | `surfaces/gui/src/api.ts` (payload types only)                                               | `ConversationMessage` names its role-specific fields; `ToolCall` type; no fetch code                                 |
| `src/itemsFromMessages.ts`                | `surfaces/gui/src/itemsFromMessages.ts`                                                      | Same mapping; explicit narrowing instead of `any`                                                                    |
| `src/cardPayloads.ts`                     | `surfaces/gui/src/cardPayloads.ts`, `components/InboxItemCard.tsx` (resolution strings)      | Payloads typed `unknown`; `itemFromInbox`; every Inbox gate resolution in one place; WS answers moved to `frames.ts` |
| `src/frames.ts`                           | `surfaces/gui/src/cardPayloads.ts`, `coworker/server/app.py` (WS handler)                    | Typed `ClientFrame` union; mode whitelists for `set_mode` and plan answers                                           |
| `src/transcript.ts`                       | frame handling in `surfaces/gui/src/App.tsx`, `gateReconciliation.ts`                        | One pure reducer instead of component state; English notice strings in place of i18n keys                            |
| `src/__tests__/itemsFromMessages.test.ts` | `surfaces/gui/src/itemsFromMessages.test.ts`                                                 | vitest → jest imports                                                                                                |

## Keeping in step

Run `scripts/diff-upstream <path-to-openworker-checkout>` to list what changed upstream in these
files since the ported commit. Port the relevant changes, then update the commit above.
