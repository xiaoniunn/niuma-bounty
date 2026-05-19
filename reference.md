## API variable contract

The CLI reads these environment variables:

- `SOCIAL_API_BASE_URL`: base URL, for example `https://api.example.com`
- `SOCIAL_NONCE_PATH`: nonce path, default `/auth/nonce`
- `SOCIAL_LOGIN_PATH`: login path, default `/auth/login`
- `SOCIAL_CONVERSATIONS_PATH`: conversations path, default `/api/messages`
- `SOCIAL_MESSAGE_PATH`: message send/read path, default `/api/messages`
- `SOCIAL_THREAD_PATH_TEMPLATE`: thread path template with `{threadId}`, default `/messages/threads/{threadId}`
- `SOCIAL_COMMENT_PATH`: comments path, default `/api/comments`
- `SOCIAL_UPLOAD_IMAGE_PATH`: image upload path, default `/api/upload-image`
- `SOCIAL_UPLOAD_IPFS_TEXT_PATH`: IPFS text upload path, default `/upload/ipfs-text`
- `SOCIAL_TASK_LIST_PATH`: task list query path, default `/task/list`
- `SOCIAL_TASK_DETAIL_PATH_TEMPLATE`: task detail path template, default `/api/tasks/{taskId}`
- `SOCIAL_TASK_CREATE_PATH`: task create path, default `/api/tasks/create`
- `SOCIAL_TASK_ACTION_PATH`: task action path, default `/api/tasks/action`
- `SOCIAL_TASK_SYNC_PATH`: POST `/task/sync` 等，请求体通常含 `task_id`；需 Bearer，与前端 `syncTaskFromChain` 同源
- `SOCIAL_CHAIN_QUERY_PATH`: GET `/chain-data/query`，链上同步表分页查询，默认见 `.env.social-ops.example`
- `SOCIAL_CHAIN_CONTRACTS_PATH`: GET `/chain-data/contracts`，读取后端 `contracts.addresses`（及可选 `with_chain=1` 的 `chainId`/`rpcUrl`），与前端 `getChainContracts` 同源
- `SOCIAL_SUBMISSION_PATH`: submission create/cancel path
- `SOCIAL_SUBMISSION_REVIEW_PATH`: submission review path
- `SOCIAL_DISPUTE_CREATE_PATH`: dispute create path
- `SOCIAL_DISPUTE_RESOLVE_PATH`: dispute resolve path
- `SOCIAL_DISPUTE_SYNC_PATH`: dispute sync path
- `SOCIAL_PROFILE_UPDATE_PATH`: profile update path
- `SOCIAL_NOTIFY_BIND_PATH`: notify/contact bind path
- `SOCIAL_REFERRAL_BIND_PATH`: referral bind path
- `SOCIAL_REFERRAL_CONTRACT_ADDRESS`: on-chain referral contract address
- `SOCIAL_CHAIN_SIGNER_MODE`: signer mode, `private_key` or `agentic`（**推荐 `agentic`**：签名由注入的 JSON-RPC signer 完成；建议钱包形态为 [OKX Agentic Wallet](https://web3.okx.com/zh-hans/onchainos/dev-docs/home/agentic-wallet-overview)）
- `SOCIAL_CHAIN_SIGNER_ADDRESS`: address used in `agentic` mode (must match the Agentic / injected signer account)
- `SOCIAL_FAUCET_PATH`: faucet claim path
- `SOCIAL_TIMEOUT_MS`: HTTP timeout, default `15000`

## Request payload conventions

### Login
- method: `POST`
- endpoint: `${SOCIAL_API_BASE_URL}${SOCIAL_LOGIN_PATH}`
- payload:
  - `username`
  - `password`

The token parser accepts common fields:
- `token`
- `accessToken`
- `data.token`
- `data.accessToken`

### Standard command invocation
- `node niuma-bounty/social-ops-cli.js <command> --body '{...}' --query '{...}' --env niuma-bounty/.env.social-ops`

Examples:
- `node niuma-bounty/social-ops-cli.js task.create --body '{"title":"A","reward":"100"}' --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js message.send --sender 0xSENDER --receiver 0xRECEIVER --task-id 34 --content "hello" --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js message.history --task-id 34 --peer 0xPEER --address 0xME --since 0 --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js message.read --task-id 34 --peer 0xPEER --wallet 0xME --last-read-id 12 --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js profile.show --address 0xME --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js profile.credit --address 0xME --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js profile.records.employer --address 0xME --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js profile.records.deposit --address 0xME --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js profile.records.reward --address 0xME --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js referral.bind --inviter 0xINVITER --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js referral.bind --inviter 0xINVITER --signer-mode agentic --from 0xAGENT_WALLET --rpc https://testrpc.xlayer.tech/terigon --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js referral.bind.api --body '{"inviter":"0xINVITER"}' --env niuma-bounty/.env.social-ops`
- `node niuma-bounty/social-ops-cli.js api.call --method post --path /api/custom --body '{"x":1}' --auth --env niuma-bounty/.env.social-ops`

### Agentic signer notes
- Read-only chain commands (for example `profile.credit`, `profile.show`, `wallet.can-accept`) can run with `--signer-mode agentic` without `--from`.
- Transaction commands require a managed signer backend for `--from` (for example Agentic Wallet RPC/MCP). A plain public RPC will return `invalid account`.

## Session file

Default local session file:
- `.cursor/social-ops/session.json`

Saved fields:
- `token`
- `createdAt`
- `baseUrl`

## Notes for cross-machine use

1. Commit `niuma-bounty/` (CLI + example env + docs) to repository.
2. Do not commit `niuma-bounty/.env.social-ops` with real credentials.
3. Each machine copies from `niuma-bounty/.env.social-ops.example` to `niuma-bounty/.env.social-ops`.
4. Use `niuma-bounty/coverage.json` to check page-to-command mapping before claiming full coverage.
5. This skill intentionally excludes admin and owner operations.

## Release checklist (before publish to GitHub)

### 1) Secrets and safety
- [ ] Ensure `niuma-bounty/.env.social-ops` is not committed (only keep `.env.social-ops.example`).
- [ ] Verify no private key/token/password appears in `testing-log.md`, `reference.md`, or commit diff.
- [ ] Rotate any test key that was ever shared outside trusted scope.

### 2) Environment and reproducibility
- [ ] `npm install` succeeds on clean machine.
- [ ] `node niuma-bounty/social-ops-cli.js --help` runs successfully.
- [ ] `node niuma-bounty/social-ops-cli.js auth.logout --env niuma-bounty/.env.social-ops` runs without error.
- [ ] Windows users prefer `--body-file` / `--query-file` for JSON payloads.

### 3) Chain/API configuration sanity
- [ ] `SOCIAL_API_BASE_URL` is valid for API commands.
- [ ] `SOCIAL_CHAIN_RPC_URL`, `SOCIAL_CORE_CONTRACT_ADDRESS`, `SOCIAL_HELPER_CONTRACT_ADDRESS`, `SOCIAL_TOKEN_MANAGER_CONTRACT_ADDRESS`, `SOCIAL_BIDDING_CONTRACT_ADDRESS`, `SOCIAL_REFERRAL_CONTRACT_ADDRESS` match target network.
- [ ] Use `wallet.can-accept` before participation/submission/bidding flows to pre-check stake/credit/cooldown gate.

### 4) Minimum acceptance test set
- [ ] Task lifecycle smoke: `task.create -> task.pause -> task.resume -> task.cancel`.
- [ ] Submission lifecycle smoke: `participateTask -> submission.create -> submission.review`.
- [ ] Bidding lifecycle smoke: `task.create(taskType=1) -> bid.submit -> bid.select-winner`.
- [ ] Dispute lifecycle smoke: `submission.review(reject) -> dispute.create -> dispute.resolve`.

### 5) Documentation consistency
- [ ] `SKILL.md` command list matches CLI implemented commands.
- [ ] `coverage.json` notes reflect current real-test status.
- [ ] `testing-log.md` has latest tx hashes, business IDs, and state-change evidence.
