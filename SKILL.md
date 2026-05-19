---
name: social-ops
description: Execute full non-admin platform workflows for user and employer roles through a reusable CLI, including auth, task lifecycle, submissions, disputes, messaging, profile, referral, uploads, and faucet actions. Use when the user asks to run frontend button-equivalent operations via agent automation, excluding admin and owner controls.
---

# Social Ops（NIUMA Bounty）

本目录 `niuma-bounty/` 为可提交到 GitHub 的完整包：CLI、环境模板、参考与覆盖表。Cursor 会在仓库根 `.cursor/skills/social-ops/SKILL.md` 发现同名技能；内容以本文件与根目录技能文件为准，保持同步。

## When to use

Use this skill when the user asks to:
- execute frontend-equivalent actions by command line
- automate user or employer workflow steps
- run non-admin operations through API/automation
- verify action coverage against frontend feature map

## Required setup

1. Ensure dependencies are installed in the project root:
   - `npm install`
2. Copy environment template:
   - `copy niuma-bounty\.env.social-ops.example niuma-bounty\.env.social-ops`
3. Fill API variables in `niuma-bounty/.env.social-ops`.
4. For chain signer choose one mode:
   - `SOCIAL_CHAIN_SIGNER_MODE=private_key` with `SOCIAL_CHAIN_PRIVATE_KEY`（本地调试常见；自动化场景勿把私钥提交进仓库）
   - **`SOCIAL_CHAIN_SIGNER_MODE=agentic` with `SOCIAL_CHAIN_SIGNER_ADDRESS`（推荐）**：链上交易由外部 JSON-RPC 注入的 signer 签名（CLI：`--signer-mode agentic`、`--from <地址>`）。**建议配合 [OKX Agentic Wallet](https://web3.okx.com/zh-hans/onchainos/dev-docs/home/agentic-wallet-overview)** 使用——面向 Agent 的托管钱包（概述见 OKX 文档），与本 CLI 的 `agentic` 模式意图一致。

## Command entrypoint

Use:
- `node niuma-bounty/social-ops-cli.js <command> [options] --env niuma-bounty/.env.social-ops`

未传 `--env` 时，CLI 默认读取**脚本同目录**下的 `.env.social-ops`（在仓库中即 `niuma-bounty/.env.social-ops`）。

## Command groups

- Auth:
  - `auth.nonce`
  - `auth.login`
  - `auth.logout`
- Message:
  - `message.conversations`
  - `message.history`
  - `message.send`
  - `message.read`
- Task:
  - `task.list`
  - `chain.query`
  - `chain.contracts`（GET，无需登录）：`SOCIAL_API_BASE_URL` + `/chain-data/contracts?with_chain=1`，返回后端 `contracts.addresses`（及 chainId/rpc），用于核对/更新 `.env.social-ops` 里链上合约地址
  - `task.detail`
  - `task.create`
  - `task.cancel`
  - `task.pause`
  - `task.resume`
  - `task.end`
  - `task.upgrade`
  - `task.withdraw-timeout`
  - `task.create.api`
  - `task.cancel.api`
  - `task.pause.api`
  - `task.resume.api`
  - `task.end.api`
  - `task.upgrade.api`
  - `task.withdraw-timeout.api`
  - `task.sync`（HTTP POST，需已登录 Bearer）：触发后端 `/task/sync` 按链上状态回写 `sj_tasks` 等；链上已变但列表/详情仍旧时可显式调用（例如 TG 审核落链后、或 `bid.select-winner` 后希望 API 数据立刻一致）
- Submission/Dispute:
  - `submission.create`
  - `submission.review`
  - `submission.cancel`
  - `dispute.create`
  - `dispute.resolve`
  - `dispute.sync`
  - `submission.create.api`
  - `submission.review.api`
  - `submission.cancel.api`
  - `dispute.create.api`
  - `dispute.resolve.api`
- Profile/Referral:
  - `profile.update`
  - `profile.bind-contact`
  - `profile.show`
  - `profile.credit`
  - `profile.records.employer`
  - `profile.records.deposit`
  - `profile.records.reward`
  - `referral.bind`
  - `referral.bind.api`
- Bidding (on-chain):
  - `bid.submit`
  - `bid.cancel`
  - `bid.select-winner`
- Utility:
  - `upload.image`
  - `upload.text-ipfs`
  - `wallet.can-accept`（读链：除 `canAcceptTask` 外，会附带 `TokenManager.getTokenToNiumaRate`、`previewStakeNiumaWei`（与前端「需押金」预言机口径 + 20 bps 冗余一致）；`getTokenInfo.niumaRate` 仅为表内兜底字段，勿单独当有效汇率）
  - `api.call` (generic endpoint invocation, do not use for admin-only endpoints)

## Payload usage

```bash
node niuma-bounty/social-ops-cli.js task.create --body "{\"title\":\"A\",\"reward\":\"100\"}" --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js task.list --query "{\"page\":1,\"limit\":20}" --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js message.send --sender 0xSENDER --receiver 0xRECEIVER --task-id 34 --content "hello" --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js message.history --task-id 34 --peer 0xPEER --address 0xME --since 0 --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js message.read --task-id 34 --peer 0xPEER --wallet 0xME --last-read-id 12 --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js profile.show --address 0xME --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js profile.credit --address 0xME --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js profile.records.deposit --address 0xME --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js referral.bind --inviter 0xINVITER --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js referral.bind --inviter 0xINVITER --signer-mode agentic --from 0xAGENT_WALLET --rpc https://testrpc.xlayer.tech/terigon --env niuma-bounty/.env.social-ops
# 同步单条任务到后端库（需先 auth.login，与前端「刷新/同步」同源）
node niuma-bounty/social-ops-cli.js task.sync --body "{\"task_id\":2}" --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js chain.contracts --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js chain.contracts --with-chain 0 --env niuma-bounty/.env.social-ops
# Windows PowerShell friendly form:
node niuma-bounty/social-ops-cli.js task.create --body-file niuma-bounty/tmp-task-create.json --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js task.list --query-file niuma-bounty/tmp-query.json --env niuma-bounty/.env.social-ops
```

## On-chain task buttons

Task actions like cancel/pause/resume/end/withdraw-timeout are **on-chain** by default (matches frontend `coreContract.*`).

Example:

```bash
node niuma-bounty/social-ops-cli.js task.cancel --task-id 123 --rpc https://testrpc.xlayer.tech/terigon --pk 0xYOUR_PRIVATE_KEY
```

Special shorthand (backward compatible):

```bash
node niuma-bounty/social-ops-cli.js login --username <u> --password <p> --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js send-dm --to <addr> --message "hello" --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js get-thread --thread-id <id> --env niuma-bounty/.env.social-ops
```

## Error handling rules

1. If request gets 401/403:
   - verify token and role permission for target command.
2. If request gets 429 or 5xx:
   - retry once after short backoff.
3. If still failing:
   - return endpoint, status code, payload summary, and concise fix hint.

## Mandatory test-and-log workflow

For every command behavior change:
1. Validate against frontend real execution path first (API vs CHAIN).
2. Run command-level tests before docs update:
   - at least one argument validation test
   - at least one execution-path test (CHAIN or API)
3. Append results to `testing-log.md` with date, command, expected, actual, pass/fail.
4. Only after tests pass, update `SKILL.md` / `reference.md` / `coverage.json`.

## Verified execution status (real chain tests)

Real successful flows have been executed and logged in `testing-log.md` for:
- Task lifecycle: `task.create`, `task.upgrade`, `task.pause`, `task.resume`, `task.cancel`, `task.end`
- Submission lifecycle: `submission.create`, `submission.review` (`approve` / `reject`), `submission.cancel`
- Dispute lifecycle: `dispute.create`, `dispute.resolve`
- Bidding lifecycle: `bid.submit`, `bid.cancel`, `bid.select-winner`
- Eligibility diagnostics: `wallet.can-accept`
- Profile info/credit reads: `profile.show`, `profile.credit`
- Profile records API queries: `profile.records.employer`, `profile.records.deposit`, `profile.records.reward`

Known business-guarded cases (expected reverts in specific states/roles) are also logged, e.g.:
- `CannotAcceptTask (0x61be4471)` when available NIUMA stake is insufficient
- `CannotCancel (0xfbc03578)` on tasks with participant/dispute history
- state/time guards such as `InvalidTime` / `TaskNotStarted`

## Output format

Return concise structured output:
- command
- endpoint
- success/failure
- key ids (task id, message id, submission id, dispute id)
- next action if failed

## Security constraints

- Never print full token or password.
- Never write plaintext password to disk.
- Use environment variables for URLs and API keys.

## Coverage reference

- See [reference.md](reference.md) for endpoint schema and path variables.
- See [coverage.json](coverage.json) for frontend-page to CLI command coverage map (non-admin scope).
