# NIUMA Social Ops CLI 发布说明（GitHub 可直接使用）

## 1. 项目简介

`niuma-bounty/` 提供一套面向 **用户/雇主非管理员功能** 的自动化 CLI，覆盖前端主要按钮行为（API 与链上混合路径），支持跨机器复用与批量执行。

适用场景：
- 自动化执行任务生命周期（创建、暂停、恢复、结束、升级、竞标、提交流程、仲裁）
- 自动化执行消息、资料、推荐绑定、IPFS 上传、记录查询
- 作为 Agent 技能入口，在多台机器上复用同一套命令规范

---

## 2. 本次发布内容

- 新增并验证：
  - `profile.show`（链上读取：资料 + 信用分 + 押金状态）
  - `profile.credit`（链上读取：信用分摘要）
  - `profile.records.employer`
  - `profile.records.deposit`
  - `profile.records.reward`
- `referral.bind` 默认改为链上执行，保留 `referral.bind.api` 兼容路径
- 签名模式升级：
  - 支持 `--signer-mode private_key|agentic`
  - 支持 `SOCIAL_CHAIN_SIGNER_MODE`、`SOCIAL_CHAIN_SIGNER_ADDRESS`
  - 只读链命令可在 `agentic` 模式下无本地私钥运行
- 文档与日志同步：
  - `SKILL.md`
  - `reference.md`
  - `.env.social-ops.example`
  - `testing-log.md`

---

## 3. 快速开始

### 3.1 安装依赖

在仓库根目录执行：

```bash
npm install
```

### 3.2 准备环境文件

```powershell
copy niuma-bounty\.env.social-ops.example niuma-bounty\.env.social-ops
```

按目标环境填写 `niuma-bounty/.env.social-ops`。

### 3.3 运行入口

```bash
node niuma-bounty/social-ops-cli.js <command> [options] --env niuma-bounty/.env.social-ops
```

---

## 4. 签名模式说明

### A) private_key（兼容旧模式）

- 配置：
  - `SOCIAL_CHAIN_SIGNER_MODE=private_key`
  - `SOCIAL_CHAIN_PRIVATE_KEY=0x...`

### B) agentic（推荐）

- 配置：
  - `SOCIAL_CHAIN_SIGNER_MODE=agentic`
  - `SOCIAL_CHAIN_SIGNER_ADDRESS=0x...`

说明：
- 只读链命令（如 `profile.credit`/`profile.show`/`wallet.can-accept`）可在 agentic 模式下运行，不要求私钥。
- 写交易命令需要可用的托管签名后端（例如 Agentic Wallet 对应 RPC/MCP 通道）；普通公共 RPC 可能返回 `invalid account`。

---

## 5. 常用命令示例

### 5.1 资料与信用分

```bash
node niuma-bounty/social-ops-cli.js profile.show --address 0xME --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js profile.credit --address 0xME --env niuma-bounty/.env.social-ops
```

### 5.2 记录查询

```bash
node niuma-bounty/social-ops-cli.js profile.records.employer --address 0xME --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js profile.records.deposit --address 0xME --env niuma-bounty/.env.social-ops
node niuma-bounty/social-ops-cli.js profile.records.reward --address 0xME --env niuma-bounty/.env.social-ops
```

### 5.3 推荐绑定（链上）

```bash
node niuma-bounty/social-ops-cli.js referral.bind --inviter 0xINVITER --env niuma-bounty/.env.social-ops
```

Agentic 签名示例：

```bash
node niuma-bounty/social-ops-cli.js referral.bind --inviter 0xINVITER --signer-mode agentic --from 0xAGENT_WALLET --rpc https://testrpc.xlayer.tech/terigon --env niuma-bounty/.env.social-ops
```

---

## 6. 跨机器复用建议

- 只提交 `niuma-bounty/` 与文档，不提交真实密钥文件
- 每台机器从 `.env.social-ops.example` 复制生成自己的 `.env.social-ops`
- 在发布前至少执行一次最小回归（见 `reference.md` 的 release checklist）
- 变更后必须追加 `testing-log.md`（记录 txHash、业务 ID、状态变化）

---

## 7. 安全注意事项

- 禁止提交真实私钥、token、密码到 GitHub
- 建议优先使用 `agentic` 模式，减少私钥在本地暴露
- 若测试中曾泄露测试密钥，发布前先轮换

---

## 8. 已知限制

- 在公共 RPC 上，`agentic` 写交易可能因无托管账户返回 `invalid account`
- 若消息/上传接口返回参数错误，请对照前端字段结构（已在 CLI 中尽量对齐）
- `upload.image` 端点通常要求 multipart/form-data（不是 JSON base64）

---

## 9. 相关文档

- `niuma-bounty/SKILL.md`
- `niuma-bounty/reference.md`
- `niuma-bounty/testing-log.md`
- `niuma-bounty/coverage.json`

