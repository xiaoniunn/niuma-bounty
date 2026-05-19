#!/usr/bin/env node
/* eslint-disable no-console */
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const dotenv = require("dotenv");
const { ethers } = require("ethers");

const CLI_DIR = __dirname;
const ROOT_DIR = process.cwd();
// Default env file lives next to this script (niuma-bounty/.env.social-ops)
const DEFAULT_ENV_FILE = path.join(CLI_DIR, ".env.social-ops");
const SESSION_FILE = path.join(ROOT_DIR, ".cursor", "social-ops", "session.json");

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      args._.push(token);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
      continue;
    }
    args[key] = next;
    i += 1;
  }
  return args;
}

function loadEnv(envPath) {
  const resolved = path.resolve(ROOT_DIR, envPath || DEFAULT_ENV_FILE);
  if (fs.existsSync(resolved)) {
    dotenv.config({ path: resolved });
  } else if (!envPath) {
    dotenv.config();
  } else {
    throw new Error(`Env file not found: ${resolved}`);
  }
}

function envConfig() {
  const baseUrl = process.env.SOCIAL_API_BASE_URL || "";
  return {
    baseUrl: baseUrl ? baseUrl.replace(/\/+$/, "") : "",
    noncePath: process.env.SOCIAL_NONCE_PATH || "/auth/nonce",
    loginPath: process.env.SOCIAL_LOGIN_PATH || "/auth/login",
    conversationsPath: process.env.SOCIAL_CONVERSATIONS_PATH || "/api/messages",
    messagePath: process.env.SOCIAL_MESSAGE_PATH || "/api/messages",
    threadPathTemplate: process.env.SOCIAL_THREAD_PATH_TEMPLATE || "/messages/threads/{threadId}",
    commentPath: process.env.SOCIAL_COMMENT_PATH || "/api/comments",
    uploadImagePath: process.env.SOCIAL_UPLOAD_IMAGE_PATH || "/api/upload-image",
    uploadIpfsTextPath: process.env.SOCIAL_UPLOAD_IPFS_TEXT_PATH || "/upload/ipfs-text",
    // API task list (matches api.config.ts getTaskList)
    taskListPath: process.env.SOCIAL_TASK_LIST_PATH || "/task/list",
    taskDetailPathTemplate: process.env.SOCIAL_TASK_DETAIL_PATH_TEMPLATE || "/api/tasks/{taskId}",
    taskCreatePath: process.env.SOCIAL_TASK_CREATE_PATH || "/api/tasks/create",
    taskActionPath: process.env.SOCIAL_TASK_ACTION_PATH || "/api/tasks/action",
    // API task sync (matches api.config.ts syncTaskFromChain)
    taskSyncPath: process.env.SOCIAL_TASK_SYNC_PATH || "/task/sync",
    // Chain table query (matches api.config.ts queryChainTable)
    chainQueryPath: process.env.SOCIAL_CHAIN_QUERY_PATH || "/chain-data/query",
    // 后端配置的合约地址（matches frontend getChainContracts → GET /chain-data/contracts）
    chainContractsPath: process.env.SOCIAL_CHAIN_CONTRACTS_PATH || "/chain-data/contracts",
    submissionPath: process.env.SOCIAL_SUBMISSION_PATH || "/task-submission/create",
    submissionReviewPath: process.env.SOCIAL_SUBMISSION_REVIEW_PATH || "/task-submission/review",
    disputeCreatePath: process.env.SOCIAL_DISPUTE_CREATE_PATH || "/task-submission/dispute",
    disputeResolvePath: process.env.SOCIAL_DISPUTE_RESOLVE_PATH || "/task-submission/resolve-dispute",
    disputeSyncPath: process.env.SOCIAL_DISPUTE_SYNC_PATH || "/sync/state/sync-dispute",
    profileUpdatePath: process.env.SOCIAL_PROFILE_UPDATE_PATH || "/user/update",
    notifyBindPath: process.env.SOCIAL_NOTIFY_BIND_PATH || "/api/notify-bind",
    referralBindPath: process.env.SOCIAL_REFERRAL_BIND_PATH || "/api/referral/bind",
    faucetPath: process.env.SOCIAL_FAUCET_PATH || "/api/faucet",
    timeoutMs: Number(process.env.SOCIAL_TIMEOUT_MS || 15000),

    // Chain execution (for bidding / on-chain buttons)
    chainRpcUrl: process.env.SOCIAL_CHAIN_RPC_URL || process.env.CHAIN_RPC_URL || "",
    chainPrivateKey:
      process.env.SOCIAL_CHAIN_PRIVATE_KEY || process.env.CHAIN_PRIVATE_KEY || "",
    chainSignerMode: process.env.SOCIAL_CHAIN_SIGNER_MODE || "private_key",
    chainSignerAddress: process.env.SOCIAL_CHAIN_SIGNER_ADDRESS || "",
    coreContractAddress:
      process.env.SOCIAL_CORE_CONTRACT_ADDRESS ||
      "0xcf52846E69a4772d5C9142d1487f4bb44d918cC5",
    helperContractAddress:
      process.env.SOCIAL_HELPER_CONTRACT_ADDRESS ||
      "0x2d9072986edfc56f9fEAd522653BB1569b516a08",
    tokenManagerContractAddress:
      process.env.SOCIAL_TOKEN_MANAGER_CONTRACT_ADDRESS ||
      "0x9dDE30701527Bf19befbF383F978EF7115204Af5",
    biddingContractAddress:
      process.env.SOCIAL_BIDDING_CONTRACT_ADDRESS ||
      "0x8578c6f4b18D25529B9f41930357331EF19e0D87",
    referralContractAddress:
      process.env.SOCIAL_REFERRAL_CONTRACT_ADDRESS ||
      "0xf097A7f4Bfc21649545F30f39DDBC7195fe2ce41",
  };
}

function ensureSessionDir() {
  fs.mkdirSync(path.dirname(SESSION_FILE), { recursive: true });
}

function saveSession(token, baseUrl) {
  ensureSessionDir();
  fs.writeFileSync(
    SESSION_FILE,
    JSON.stringify(
      {
        token,
        baseUrl,
        createdAt: new Date().toISOString(),
      },
      null,
      2
    )
  );
}

function loadSessionToken() {
  if (!fs.existsSync(SESSION_FILE)) {
    return null;
  }
  const data = JSON.parse(fs.readFileSync(SESSION_FILE, "utf8"));
  return data.token || null;
}

function clearSession() {
  if (fs.existsSync(SESSION_FILE)) {
    fs.unlinkSync(SESSION_FILE);
  }
}

function maskToken(token) {
  if (!token || token.length < 10) {
    return "***";
  }
  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

function extractToken(payload) {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  return (
    payload.token ||
    payload.accessToken ||
    (payload.data && (payload.data.token || payload.data.accessToken)) ||
    null
  );
}

function formatAxiosError(error) {
  if (error.response) {
    return {
      status: error.response.status,
      endpoint: `${error.config?.method?.toUpperCase() || "REQUEST"} ${error.config?.url || ""}`,
      data: error.response.data,
      message: error.message,
    };
  }
  return {
    status: "NO_RESPONSE",
    endpoint: error.config?.url || "unknown",
    message: error.message,
  };
}

async function withRetry(fn) {
  try {
    return await fn();
  } catch (error) {
    const code = error?.response?.status;
    if (code === 429 || (code >= 500 && code <= 599)) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      return fn();
    }
    throw error;
  }
}

function parseJsonFlag(raw, flagName) {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON for --${flagName}`);
  }
}

function parseJsonFromFile(filePath, flagName) {
  if (!filePath) return undefined;
  const resolved = path.resolve(ROOT_DIR, filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`File for --${flagName} not found: ${resolved}`);
  }
  try {
    const txt = fs.readFileSync(resolved, "utf8");
    return JSON.parse(txt);
  } catch {
    throw new Error(`Invalid JSON in --${flagName} file: ${resolved}`);
  }
}

function requireAuthToken(args) {
  const token = args.token || loadSessionToken() || process.env.SOCIAL_TOKEN;
  if (!token) {
    throw new Error("Missing token. Run auth.login first or pass --token.");
  }
  return token;
}

function authHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function printOk(payload) {
  console.log(JSON.stringify(payload, null, 2));
}

async function requestWithShape(client, method, apiPath, body, token, query) {
  return withRetry(() =>
    client.request({
      method,
      url: apiPath,
      data: body,
      params: query,
      headers: authHeaders(token),
    })
  );
}

function commandSpec(cfg) {
  return {
    "auth.nonce": { method: "get", path: cfg.noncePath, auth: false },
    "auth.login": { method: "post", path: cfg.loginPath, auth: false },
    "auth.logout": { localOnly: true },
    "message.conversations": { method: "get", path: cfg.conversationsPath, auth: true },
    "message.history": { method: "get", path: cfg.messagePath, auth: true },
    "message.send": { method: "post", path: cfg.messagePath, auth: true },
    "message.read": { method: "post", path: cfg.messagePath, auth: true },
    "comment.send": { method: "post", path: cfg.commentPath, auth: true },
    "upload.image": { method: "post", path: cfg.uploadImagePath, auth: true },
    "upload.text-ipfs": { method: "post", path: cfg.uploadIpfsTextPath, auth: true },
    // Task list (HTTP, same as frontend api.config.ts getTaskList)
    "task.list": { method: "get", path: cfg.taskListPath, auth: false },
    // Chain table query (HTTP, same as frontend api.config.ts queryChainTable)
    "chain.query": { method: "get", path: cfg.chainQueryPath, auth: false },
    "chain.contracts": { method: "get", path: cfg.chainContractsPath, auth: false },
    "task.detail": { method: "get", pathTemplate: cfg.taskDetailPathTemplate, auth: false },
    "task.create": { chain: true },
    "task.create.api": { method: "post", path: cfg.taskCreatePath, auth: true },
    // Default task actions: on-chain (matches frontend coreContract.* buttons)
    "task.cancel": { chain: true },
    "task.pause": { chain: true },
    "task.resume": { chain: true },
    "task.end": { chain: true },
    "task.withdraw-timeout": { chain: true },

    // Explicit HTTP variants (backend orchestration / sync)
    "task.cancel.api": { method: "post", path: cfg.taskActionPath, auth: true },
    "task.pause.api": { method: "post", path: cfg.taskActionPath, auth: true },
    "task.resume.api": { method: "post", path: cfg.taskActionPath, auth: true },
    "task.end.api": { method: "post", path: cfg.taskActionPath, auth: true },
    "task.withdraw-timeout.api": { method: "post", path: cfg.taskActionPath, auth: true },
    "task.upgrade": { chain: true },
    "task.upgrade.api": { method: "post", path: cfg.taskActionPath, auth: true },
    "task.sync": { method: "post", path: cfg.taskSyncPath, auth: true },
    "submission.create": { chain: true },
    "submission.review": { chain: true },
    "submission.cancel": { chain: true },
    "submission.create.api": { method: "post", path: cfg.submissionPath, auth: true },
    "submission.review.api": { method: "post", path: cfg.submissionReviewPath, auth: true },
    "submission.cancel.api": { method: "post", path: cfg.submissionPath, auth: true },
    "dispute.create": { chain: true },
    "dispute.resolve": { chain: true },
    "dispute.create.api": { method: "post", path: cfg.disputeCreatePath, auth: true },
    "dispute.resolve.api": { method: "post", path: cfg.disputeResolvePath, auth: true },
    "dispute.sync": { method: "post", path: cfg.disputeSyncPath, auth: true },
    "profile.update": { method: "post", path: cfg.profileUpdatePath, auth: true },
    "profile.bind-contact": { method: "post", path: cfg.notifyBindPath, auth: true },
    "profile.show": { chain: true },
    "profile.credit": { chain: true },
    "referral.bind": { chain: true },
    "referral.bind.api": { method: "post", path: cfg.referralBindPath, auth: true },
    "profile.records.employer": { method: "get", path: cfg.chainQueryPath, auth: false },
    "profile.records.deposit": { method: "get", path: cfg.chainQueryPath, auth: false },
    "profile.records.reward": { method: "get", path: cfg.chainQueryPath, auth: false },
    "faucet.claim-gas": { method: "post", path: cfg.faucetPath, auth: false },

    // Bidding (on-chain)
    "bid.submit": { chain: true },
    "bid.cancel": { chain: true },
    "bid.select-winner": { chain: true },
    "wallet.can-accept": { chain: true },

    "api.call": { dynamic: true },
  };
}

function aliases(inputCommand) {
  const old = {
    login: "auth.login",
    logout: "auth.logout",
    "send-dm": "message.send",
    "get-thread": "message.history",
  };
  return old[inputCommand] || inputCommand;
}

function requireChainConfig(cfg, args, opts = {}) {
  const allowReadOnly = Boolean(opts.allowReadOnly);
  const rpcUrl = args.rpc || cfg.chainRpcUrl;
  if (!rpcUrl) throw new Error("Missing chain RPC url. Set SOCIAL_CHAIN_RPC_URL or pass --rpc.");
  const signerMode = String(args["signer-mode"] || cfg.chainSignerMode || "private_key").toLowerCase();
  if (!["private_key", "agentic"].includes(signerMode)) {
    throw new Error("Invalid signer mode. Use private_key or agentic.");
  }
  if (signerMode === "private_key") {
    const privateKey = args.pk || args["private-key"] || cfg.chainPrivateKey;
    if (!privateKey && !allowReadOnly)
      throw new Error(
        "Missing chain private key. Set SOCIAL_CHAIN_PRIVATE_KEY/pass --pk or switch to --signer-mode agentic."
      );
    return { rpcUrl, signerMode, privateKey, signerAddress: null };
  }
  const signerAddress = args.from || cfg.chainSignerAddress;
  if (!signerAddress || !ethers.isAddress(String(signerAddress))) {
    if (allowReadOnly) {
      return { rpcUrl, signerMode, privateKey: null, signerAddress: null };
    }
    throw new Error(
      "Missing signer address for agentic mode. Set SOCIAL_CHAIN_SIGNER_ADDRESS or pass --from <address>."
    );
  }
  return { rpcUrl, signerMode, privateKey: null, signerAddress: ethers.getAddress(String(signerAddress)) };
}

function coreAbiLite() {
  return [
    "function createTask(string _title, string _description, uint8 _taskType, uint256 _bountyPerUser, uint256 _maxParticipants, uint256 _startTime, uint256 _endTime, string _requirements, address _tokenAddress, uint256 _categoryId, string _expandKey, string _expandValue) external returns (uint256)",
    "function submitTask(uint256 _taskId, string _proofHash, string _metadata) external",
    "function approveSubmission(uint256 _taskId, address _participant) external",
    "function rejectSubmission(uint256 _taskId, address _participant, string _reason) external",
    "function rejectSubmissionWithSlash(uint256 _taskId, address _participant, string _reason, bool _slash) external",
    "function batchApprove(uint256 _taskId, address[] _participants) external",
    "function cancelSubmission(uint256 _taskId, string _reason) external",
    "function createDispute(uint256 _taskId, address _participant, string _reason, string _evidenceHash) external",
    "function resolveDispute(uint256 _taskId, uint256 _disputeIndex, bool _hunterWins, string _resolutionReason, bool _slash) external",
    "function cancelTask(uint256 _taskId) external",
    "function participateTask(uint256 _taskId) external",
    "function endTask(uint256 _taskId) external",
    "function pauseTask(uint256 _taskId) external",
    "function unpauseTask(uint256 _taskId) external",
    "function withdrawOnReviewTimeout(uint256 _taskId) external",
    "function registry() view returns (address)",
    "function tasks(uint256 _taskId) view returns (uint256 id, address creator, address hunter, string memory title, string memory description, uint256 bountyPerUser, uint256 totalBounty, uint256 maxParticipants, uint256 currentParticipants, uint256 startTime, uint256 endTime, uint8 taskType, uint8 status, uint8 disputeStatus, string memory requirements, uint256 createdAt, uint256 completedAt, bool isRefunded, address tokenAddress, uint256 categoryId, bool isPaused)",
    "event TaskCreated(uint256 indexed taskId, address indexed creator, string title, uint8 taskType, uint256 bountyPerUser, uint256 maxParticipants, uint256 startTime, uint256 endTime)",
    "event TaskSubmitted(uint256 indexed taskId, address indexed participant, string proofHash, string metadata)",
    "event TaskSubmissionApproved(uint256 indexed taskId, address indexed participant, uint256 payoutAmount)",
    "event TaskSubmissionRejected(uint256 indexed taskId, address indexed participant, string reason)",
    "event DisputeCreated(uint256 indexed taskId, address indexed initiator, string reason)",
    "event DisputeResolved(uint256 indexed taskId, address indexed resolver, bool hunterWins, uint256 payoutAmount)",
  ];
}

function registryAbiLite() {
  return [
    "function userProfileCreditContract() view returns (address)",
    "function tokenManagerContract() view returns (address)",
  ];
}

function userProfileCreditAbiLite() {
  return [
    "function canAcceptTask(address user, uint256 reward, address token) view returns (bool)",
    "function canAcceptTask(address user, uint256 reward) view returns (bool)",
    "function getCredit(address user) view returns (uint16 hunter, uint16 employer)",
    "function getUserAccount(address user) view returns (tuple(string nickname,string avatar,string bio,uint256 profileCreatedAt,uint256 profileUpdatedAt,string telegram,string twitter,string email,uint16 hunterScore,uint16 employerScore,uint32 hunterSuccess,uint32 employerSuccess,bool creditInitialized))",
    "function credits(address user) view returns (uint16 hunterScore, uint16 employerScore, uint32 hunterSuccess, uint32 employerSuccess, bool initialized)",
    "function profiles(address user) view returns (string nickname, string avatar, string bio, uint256 createdAt, uint256 updatedAt)",
    "function telegram(address user) view returns (string)",
    "function twitter(address user) view returns (string)",
    "function email(address user) view returns (string)",
    "function hunterStake(address user) view returns (uint256)",
    "function lockedStake(address user) view returns (uint256)",
    "function isStakeExempt(address user) view returns (bool)",
    "function banned(address user) view returns (bool)",
    "function minCreditScore() view returns (uint8)",
    "function taskCooldown() view returns (uint256)",
    "function minHunterStake() view returns (uint256)",
    "function stakeToken() view returns (address)",
    "function stakeRatio() view returns (uint256)",
  ];
}

function biddingAbiLite() {
  return [
    "function minBidPercent() view returns (uint256)",
    "function submitBid(uint256 _taskId, uint256 _bidAmount, string _proposal, string _contactInfo) external",
    "function cancelBid(uint256 _taskId) external",
    "function selectBidder(uint256 _taskId, address _selectedBidder) external",
  ];
}

function referralAbiLite() {
  return ["function bindInviter(address _inviter) external"];
}

function helperAbiLite() {
  return ["function upgradeTask(uint256,uint256,uint256) external payable"];
}

function tokenManagerAbiLite() {
  return [
    "function calculateFee(address _token, uint256 _amount) view returns (uint256)",
    "function getTokenInfo(address _token) view returns (tuple(address tokenAddress, string symbol, uint8 decimals, uint256 baseFee, uint256 communityFeePercentage, uint256 developerFeePercentage, uint256 referralFeePercentage, uint256 minAmount, uint256 maxAmount, bool enabled, uint256 sortOrder, uint256 niumaRate))",
    "function getTokenToNiumaRate(address _token) view returns (uint256)",
    "function previewStakeNiumaWei(address token, uint256 rewardTokenWei, uint256 stakeRatioPct, uint16 bufferBps) view returns (uint256 stakeWei)",
  ];
}

function erc20AbiLite() {
  return [
    "function approve(address spender, uint256 amount) returns (bool)",
    "function allowance(address owner, address spender) view returns (uint256)",
    "function balanceOf(address account) view returns (uint256)",
  ];
}

async function chainContracts(cfg, args, opts = {}) {
  const allowReadOnly = Boolean(opts.allowReadOnly);
  const { rpcUrl, privateKey, signerMode, signerAddress } = requireChainConfig(cfg, args, opts);
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  let wallet = null;
  if (signerMode === "agentic") {
    if (signerAddress) {
      wallet = await provider.getSigner(signerAddress);
    }
  } else if (privateKey) {
    wallet = new ethers.Wallet(privateKey, provider);
  }
  if (!wallet && !allowReadOnly) {
    throw new Error("No transaction signer available. Configure signer mode and account first.");
  }
  const fromAddress = wallet
    ? typeof wallet.getAddress === "function"
      ? await wallet.getAddress()
      : wallet.address
    : null;

  const coreAddr = args.core || cfg.coreContractAddress;
  const helperAddr = args.helper || cfg.helperContractAddress;
  const tokenManagerAddr = args["token-manager"] || cfg.tokenManagerContractAddress;
  const biddingAddr = args.bidding || cfg.biddingContractAddress;
  const referralAddr = args.referral || cfg.referralContractAddress;
  if (!ethers.isAddress(coreAddr)) throw new Error("Invalid core contract address.");
  if (!ethers.isAddress(helperAddr)) throw new Error("Invalid helper contract address.");
  if (!ethers.isAddress(tokenManagerAddr)) throw new Error("Invalid token manager contract address.");
  if (!ethers.isAddress(biddingAddr)) throw new Error("Invalid bidding contract address.");
  if (!ethers.isAddress(referralAddr)) throw new Error("Invalid referral contract address.");

  const coreRead = new ethers.Contract(coreAddr, coreAbiLite(), provider);
  const coreWrite = new ethers.Contract(coreAddr, coreAbiLite(), wallet || provider);
  const helperWrite = new ethers.Contract(helperAddr, helperAbiLite(), wallet || provider);
  const tokenManagerRead = new ethers.Contract(tokenManagerAddr, tokenManagerAbiLite(), provider);
  const bidding = new ethers.Contract(biddingAddr, biddingAbiLite(), wallet || provider);
  const referralWrite = new ethers.Contract(referralAddr, referralAbiLite(), wallet || provider);
  return {
    provider,
    wallet,
    coreRead,
    coreWrite,
    helperWrite,
    tokenManagerRead,
    bidding,
    referralWrite,
    coreAddr,
    helperAddr,
    tokenManagerAddr,
    biddingAddr,
    referralAddr,
    rpcUrl,
    fromAddress,
    signerMode,
  };
}

function normalizeAddress(addr, field) {
  if (!addr || !ethers.isAddress(String(addr))) throw new Error(`Invalid ${field} address.`);
  return ethers.getAddress(String(addr));
}

function simplifyTaskState(row) {
  return {
    status: Number(row.status),
    disputeStatus: Number(row.disputeStatus),
    isPaused: Boolean(row.isPaused),
    currentParticipants: Number(row.currentParticipants),
    maxParticipants: Number(row.maxParticipants),
    hunter: String(row.hunter || ""),
  };
}

function extractEventArgs(receipt, contract, eventName) {
  for (const log of receipt.logs || []) {
    try {
      const parsed = contract.interface.parseLog(log);
      if (parsed && parsed.name === eventName) {
        return parsed.args;
      }
    } catch {
      // ignore non-matching logs
    }
  }
  return null;
}

function isNativeTokenAddress(addr) {
  const s = String(addr || "").toLowerCase();
  return (
    s === "" ||
    s === "0x" ||
    s === "0x0" ||
    s === ethers.ZeroAddress.toLowerCase() ||
    s === "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
  );
}

function lowerHexAddress(value, fieldName) {
  const normalized = normalizeAddress(value, fieldName);
  return normalized.toLowerCase();
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const parsedBody =
    parseJsonFromFile(args["body-file"], "body-file") ?? parseJsonFlag(args.body, "body");
  const parsedQuery =
    parseJsonFromFile(args["query-file"], "query-file") ?? parseJsonFlag(args.query, "query");
  const rawCommand = args._[0];
  const command = aliases(rawCommand);
  if (!command || args.help) {
    console.log(
      "Core commands: auth.nonce, auth.login, auth.logout, message.send, message.history, task.list, chain.query, chain.contracts, task.create, task.cancel, task.upgrade, task.sync, submission.create, submission.review, dispute.create, profile.update, profile.show, profile.credit, profile.records.employer, profile.records.deposit, profile.records.reward, referral.bind, referral.bind.api, faucet.claim-gas, bid.submit, bid.cancel, bid.select-winner, wallet.can-accept"
    );
    console.log(
      "Default env: niuma-bounty/.env.social-ops (next to this script). Optional: --env <path>. Chain signer: --signer-mode private_key|agentic. Use --body/--query JSON or --body-file/--query-file."
    );
    process.exit(0);
  }

  if (command === "auth.logout") {
    clearSession();
    printOk({ command, success: true, message: "Session cleared." });
    process.exit(0);
  }

  loadEnv(args.env);
  const cfg = envConfig();
  const spec = commandSpec(cfg)[command];
  if (!spec) {
    throw new Error(`Unknown command: ${command}`);
  }

  const client = axios.create({
    baseURL: cfg.baseUrl,
    timeout: cfg.timeoutMs,
  });

  try {
    if (spec.chain) {
      if (command === "profile.show" || command === "profile.credit") {
        const candidate = args.address || args.user || args.wallet;
        if (!candidate || !ethers.isAddress(String(candidate))) {
          throw new Error(`${command} requires --address <wallet>.`);
        }
        const target = ethers.getAddress(String(candidate));
        const { coreRead, coreAddr, rpcUrl } = await chainContracts(cfg, args, { allowReadOnly: true });
        const registryAddr = await coreRead.registry();
        const registry = new ethers.Contract(registryAddr, registryAbiLite(), coreRead.runner);
        const userProfileCreditAddr = await registry.userProfileCreditContract();
        const upc = new ethers.Contract(userProfileCreditAddr, userProfileCreditAbiLite(), coreRead.runner);

        let account = null;
        try {
          account = await upc.getUserAccount(target);
        } catch {
          account = null;
        }

        let credit = null;
        try {
          credit = await upc.getCredit(target);
        } catch {
          credit = null;
        }

        let creditsRow = null;
        try {
          creditsRow = await upc.credits(target);
        } catch {
          creditsRow = null;
        }

        let profileRow = null;
        try {
          profileRow = await upc.profiles(target);
        } catch {
          profileRow = null;
        }

        const [tg, tw, em, hunterStake, lockedStake, isStakeExempt, isBanned, minCreditScore, taskCooldown, minHunterStake, stakeToken] =
          await Promise.all([
            upc.telegram(target).catch(() => ""),
            upc.twitter(target).catch(() => ""),
            upc.email(target).catch(() => ""),
            upc.hunterStake(target).catch(() => 0n),
            upc.lockedStake(target).catch(() => 0n),
            upc.isStakeExempt(target).catch(() => false),
            upc.banned(target).catch(() => false),
            upc.minCreditScore().catch(() => 0),
            upc.taskCooldown().catch(() => 0),
            upc.minHunterStake().catch(() => 0n),
            upc.stakeToken().catch(() => ethers.ZeroAddress),
          ]);

        const creditSummary = {
          hunterScore: Number(
            credit?.hunter ?? account?.hunterScore ?? creditsRow?.hunterScore ?? 0
          ),
          employerScore: Number(
            credit?.employer ?? account?.employerScore ?? creditsRow?.employerScore ?? 0
          ),
          creditInitialized: Boolean(
            account?.creditInitialized ?? creditsRow?.initialized ?? false
          ),
          hunterSuccess: Number(account?.hunterSuccess ?? creditsRow?.hunterSuccess ?? 0),
          employerSuccess: Number(account?.employerSuccess ?? creditsRow?.employerSuccess ?? 0),
          minCreditScore: Number(minCreditScore),
        };

        if (command === "profile.credit") {
          printOk({
            command,
            success: true,
            chain: { rpcUrl, core: coreAddr, registry: registryAddr, userProfileCredit: userProfileCreditAddr },
            address: target,
            data: creditSummary,
          });
          process.exit(0);
        }

        const totalStakeWei = BigInt(hunterStake.toString());
        const lockedStakeWei = BigInt(lockedStake.toString());
        const availableStakeWei = totalStakeWei >= lockedStakeWei ? totalStakeWei - lockedStakeWei : 0n;
        printOk({
          command,
          success: true,
          chain: { rpcUrl, core: coreAddr, registry: registryAddr, userProfileCredit: userProfileCreditAddr },
          address: target,
          data: {
            profile: {
              nickname: String(account?.nickname ?? profileRow?.nickname ?? ""),
              avatar: String(account?.avatar ?? profileRow?.avatar ?? ""),
              bio: String(account?.bio ?? profileRow?.bio ?? ""),
              telegram: String(account?.telegram ?? tg ?? ""),
              twitter: String(account?.twitter ?? tw ?? ""),
              email: String(account?.email ?? em ?? ""),
              profileCreatedAt: Number(account?.profileCreatedAt ?? profileRow?.createdAt ?? 0),
              profileUpdatedAt: Number(account?.profileUpdatedAt ?? profileRow?.updatedAt ?? 0),
            },
            credit: creditSummary,
            stake: {
              stakeToken: String(stakeToken),
              totalStakeWei: totalStakeWei.toString(),
              lockedStakeWei: lockedStakeWei.toString(),
              availableStakeWei: availableStakeWei.toString(),
              isStakeExempt: Boolean(isStakeExempt),
              banned: Boolean(isBanned),
              minHunterStakeWei: String(minHunterStake),
              taskCooldownSeconds: Number(taskCooldown),
            },
          },
        });
        process.exit(0);
      }

      if (command === "wallet.can-accept") {
        const taskId = Number(args["task-id"] || args.taskId);
        const candidate = args.address || args.user || args.hunter;
        if (!Number.isFinite(taskId) || taskId <= 0) {
          throw new Error("wallet.can-accept requires --task-id.");
        }
        if (!candidate || !ethers.isAddress(String(candidate))) {
          throw new Error("wallet.can-accept requires --address <wallet>.");
        }
        const { coreRead, coreAddr, rpcUrl } = await chainContracts(cfg, args, { allowReadOnly: true });
        const row = await coreRead.tasks(taskId);
        const registryAddr = await coreRead.registry();
        const registry = new ethers.Contract(registryAddr, registryAbiLite(), coreRead.runner);
        const userProfileCreditAddr = await registry.userProfileCreditContract();
        const tokenManagerAddr = await registry.tokenManagerContract();
        const upc = new ethers.Contract(userProfileCreditAddr, userProfileCreditAbiLite(), coreRead.runner);
        const tm = new ethers.Contract(tokenManagerAddr, tokenManagerAbiLite(), coreRead.runner);
        const bountyPerUserWei = BigInt(row.bountyPerUser.toString());
        const token = String(row.tokenAddress || ethers.ZeroAddress);
        /** 与前端任务详情一致：万分比冗余 */
        const PREVIEW_BUFFER_BPS = 20;
        let tokenToNiumaRateWei = null;
        let stakeRatioPct = null;
        let previewStakeNiumaWei = null;
        try {
          const r = await tm.getTokenToNiumaRate(token);
          tokenToNiumaRateWei = BigInt(r.toString()).toString();
        } catch {
          tokenToNiumaRateWei = null;
        }
        try {
          const sr = await upc.stakeRatio();
          stakeRatioPct = BigInt(sr.toString()).toString();
        } catch {
          stakeRatioPct = null;
        }
        try {
          if (stakeRatioPct != null) {
            const p = await tm.previewStakeNiumaWei(
              token,
              bountyPerUserWei,
              BigInt(stakeRatioPct),
              PREVIEW_BUFFER_BPS
            );
            previewStakeNiumaWei = BigInt(p.toString()).toString();
          }
        } catch {
          previewStakeNiumaWei = null;
        }
        let canAccept = false;
        let source = "userProfileCredit";
        let detail = "queried userProfileCredit.canAcceptTask";
        try {
          canAccept = await upc.canAcceptTask(String(candidate), bountyPerUserWei, token);
        } catch {
          try {
            canAccept = await upc.canAcceptTask(String(candidate), bountyPerUserWei);
          } catch {
            // Some deployed versions may not expose canAcceptTask signatures for public calls.
            // Fallback to simulate participateTask from candidate to detect credit/stake gate.
            source = "participateTask-simulation";
            const data = coreRead.interface.encodeFunctionData("participateTask", [taskId]);
            try {
              await coreRead.runner.call({ to: coreAddr, from: String(candidate), data });
              canAccept = true;
              detail = "simulate participateTask succeeded";
            } catch (simErr) {
              const revertData = String(simErr?.data || "").toLowerCase();
              if (revertData.startsWith("0x61be4471")) {
                canAccept = false;
                detail = "simulate participateTask reverted CannotAcceptTask(0x61be4471)";
              } else {
                canAccept = false;
                detail = `simulate participateTask reverted ${revertData || "unknown"}`;
              }
            }
          }
        }
        printOk({
          command,
          success: true,
          chain: {
            rpcUrl,
            core: coreAddr,
            registry: registryAddr,
            userProfileCredit: userProfileCreditAddr,
            tokenManager: tokenManagerAddr,
          },
          taskId,
          address: ethers.getAddress(String(candidate)),
          stateChange: {
            taskBountyPerUserWei: bountyPerUserWei.toString(),
            taskToken: token,
            canAcceptTask: Boolean(canAccept),
            source,
            detail,
            tokenToNiumaRateWei,
            stakeRatioPct,
            previewStakeNiumaWei,
            previewStakeBufferBps: PREVIEW_BUFFER_BPS,
          },
        });
        process.exit(0);
      }

      if (command === "task.create") {
        const body = parsedBody;
        if (!body || typeof body !== "object") {
          throw new Error("task.create requires --body JSON payload.");
        }
        const {
          title,
          description,
          taskType = 0,
          bountyPerUser,
          maxParticipants,
          startTime,
          endTime,
          requirements = "",
          tokenAddress,
          categoryId = 0,
          expandKey = "",
          expandValue = "",
          decimals = 18,
        } = body;
        if (!title || !description) throw new Error("task.create missing title/description.");
        if (bountyPerUser == null) throw new Error("task.create missing bountyPerUser.");
        const maxParts = Number(maxParticipants ?? (Number(taskType) === 1 ? 1 : 0));
        if (!Number.isFinite(maxParts) || maxParts < 1) throw new Error("task.create invalid maxParticipants.");
        const startTs = Number(startTime);
        const endTs = Number(endTime);
        if (!Number.isFinite(startTs) || !Number.isFinite(endTs) || startTs <= 0 || endTs <= startTs) {
          throw new Error("task.create invalid startTime/endTime unix seconds.");
        }
        const token = isNativeTokenAddress(tokenAddress) ? ethers.ZeroAddress : normalizeAddress(tokenAddress, "token");
        const dec = Number(decimals);
        if (!Number.isInteger(dec) || dec < 0 || dec > 36) throw new Error("task.create invalid decimals.");
        const bountyWei = ethers.parseUnits(String(bountyPerUser), dec);
        const taskTypeInt = Number(taskType);
        if (![0, 1].includes(taskTypeInt)) throw new Error("task.create taskType must be 0 or 1.");

        const {
          wallet,
          fromAddress,
          coreWrite,
          tokenManagerRead,
          coreAddr,
          tokenManagerAddr,
          rpcUrl,
        } = await chainContracts(cfg, args);

        const totalBounty = bountyWei * BigInt(maxParts);
        const fee = await tokenManagerRead.calculateFee(token, totalBounty);
        const totalAmount = totalBounty + BigInt(fee.toString());
        if (token !== ethers.ZeroAddress) {
          const erc20 = new ethers.Contract(token, erc20AbiLite(), wallet);
          const allowance = await erc20.allowance(fromAddress, coreAddr);
          if (allowance < totalAmount) {
            await (await erc20.approve(coreAddr, ethers.MaxUint256)).wait();
          }
        }
        const txArgs = [
          String(title),
          String(description),
          taskTypeInt,
          bountyWei,
          maxParts,
          startTs,
          endTs,
          String(requirements),
          token,
          Number(categoryId),
          String(expandKey),
          String(expandValue),
        ];
        const tx =
          token === ethers.ZeroAddress
            ? await coreWrite.createTask(...txArgs, { value: totalAmount })
            : await coreWrite.createTask(...txArgs);
        const receipt = await tx.wait();
        const created = extractEventArgs(receipt, coreWrite, "TaskCreated");
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, core: coreAddr, tokenManager: tokenManagerAddr },
          createdTaskId: created ? Number(created.taskId) : null,
          stateChange: {
            token,
            bountyPerUserWei: bountyWei.toString(),
            maxParticipants: maxParts,
            totalBountyWei: totalBounty.toString(),
            feeWei: String(fee),
            totalAmountWei: totalAmount.toString(),
          },
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "task.upgrade") {
        const body = parsedBody;
        if (!body || typeof body !== "object") throw new Error("task.upgrade requires --body JSON.");
        const taskId = Number(body.taskId ?? args["task-id"] ?? args.taskId);
        const newBountyPerUserWei = body.newBountyPerUserWei;
        const newMaxParticipants = Number(body.newMaxParticipants);
        const tokenAddress = body.tokenAddress;
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error("task.upgrade requires valid taskId.");
        if (!/^\d+$/.test(String(newBountyPerUserWei ?? ""))) throw new Error("task.upgrade newBountyPerUserWei must be integer string.");
        if (!Number.isFinite(newMaxParticipants) || newMaxParticipants < 1) throw new Error("task.upgrade invalid newMaxParticipants.");
        const token = isNativeTokenAddress(tokenAddress) ? ethers.ZeroAddress : normalizeAddress(tokenAddress, "token");
        const {
          wallet,
          fromAddress,
          helperWrite,
          tokenManagerRead,
          helperAddr,
          tokenManagerAddr,
          rpcUrl,
        } = await chainContracts(cfg, args);
        const newBounty = BigInt(String(newBountyPerUserWei));
        const newTotal = newBounty * BigInt(newMaxParticipants);
        const fee = await tokenManagerRead.calculateFee(token, newTotal);
        const totalNeeded = newTotal + BigInt(fee.toString());
        if (token !== ethers.ZeroAddress) {
          const erc20 = new ethers.Contract(token, erc20AbiLite(), wallet);
          const allowance = await erc20.allowance(fromAddress, helperAddr);
          if (allowance < totalNeeded) {
            await (await erc20.approve(helperAddr, ethers.MaxUint256)).wait();
          }
        }
        const tx =
          token === ethers.ZeroAddress
            ? await helperWrite.upgradeTask(taskId, newBounty, newMaxParticipants, { value: totalNeeded })
            : await helperWrite.upgradeTask(taskId, newBounty, newMaxParticipants);
        const receipt = await tx.wait();
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, helper: helperAddr, tokenManager: tokenManagerAddr },
          taskId,
          stateChange: {
            newBountyPerUserWei: newBounty.toString(),
            newMaxParticipants,
            feeWei: String(fee),
            totalNeededWei: totalNeeded.toString(),
          },
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "submission.create") {
        const body = parsedBody;
        if (!body || typeof body !== "object") throw new Error("submission.create requires --body JSON.");
        const taskId = Number(body.taskId ?? args["task-id"] ?? args.taskId);
        const proofHash = String(body.proofHash ?? "");
        const metadata = String(body.metadata ?? "");
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error("submission.create requires valid taskId.");
        if (!proofHash) throw new Error("submission.create requires proofHash.");
        const { wallet, coreWrite, coreAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);
        const tx = await coreWrite.submitTask(taskId, proofHash, metadata);
        const receipt = await tx.wait();
        const submitted = extractEventArgs(receipt, coreWrite, "TaskSubmitted");
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, core: coreAddr },
          taskId,
          stateChange: {
            proofHash,
            metadata,
            eventParticipant: submitted ? String(submitted.participant) : null,
          },
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "submission.cancel") {
        const body = parsedBody || {};
        const taskId = Number(body.taskId ?? args["task-id"] ?? args.taskId);
        const reason = String(body.reason ?? "user_withdraw_submission");
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error("submission.cancel requires valid taskId.");
        const { wallet, coreWrite, coreAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);
        const tx = await coreWrite.cancelSubmission(taskId, reason);
        const receipt = await tx.wait();
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, core: coreAddr },
          taskId,
          stateChange: { reason },
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "submission.review") {
        const body = parsedBody;
        if (!body || typeof body !== "object") throw new Error("submission.review requires --body JSON.");
        const taskId = Number(body.taskId ?? args["task-id"] ?? args.taskId);
        const action = String(body.action || "").toLowerCase();
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error("submission.review requires valid taskId.");
        const { wallet, coreWrite, coreAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);
        let tx;
        if (action === "approve") {
          tx = await coreWrite.approveSubmission(taskId, normalizeAddress(body.participant, "participant"));
        } else if (action === "reject") {
          tx = await coreWrite.rejectSubmission(taskId, normalizeAddress(body.participant, "participant"), String(body.reason || ""));
        } else if (action === "reject-slash") {
          tx = await coreWrite.rejectSubmissionWithSlash(taskId, normalizeAddress(body.participant, "participant"), String(body.reason || ""), true);
        } else if (action === "batch-approve") {
          const participants = Array.isArray(body.participants) ? body.participants.map((p) => normalizeAddress(p, "participants")) : [];
          if (!participants.length) throw new Error("submission.review batch-approve requires participants[].");
          tx = await coreWrite.batchApprove(taskId, participants);
        } else {
          throw new Error("submission.review action must be approve|reject|reject-slash|batch-approve.");
        }
        const receipt = await tx.wait();
        const approvedEvt = extractEventArgs(receipt, coreWrite, "TaskSubmissionApproved");
        const rejectedEvt = extractEventArgs(receipt, coreWrite, "TaskSubmissionRejected");
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, core: coreAddr },
          taskId,
          action,
          stateChange: {
            approvedParticipant: approvedEvt ? String(approvedEvt.participant) : null,
            rejectedParticipant: rejectedEvt ? String(rejectedEvt.participant) : null,
            rejectReason: rejectedEvt ? String(rejectedEvt.reason) : null,
          },
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "dispute.create") {
        const body = parsedBody;
        if (!body || typeof body !== "object") throw new Error("dispute.create requires --body JSON.");
        const taskId = Number(body.taskId ?? args["task-id"] ?? args.taskId);
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error("dispute.create requires valid taskId.");
        const participant = normalizeAddress(body.participant, "participant");
        const reason = String(body.reason || "");
        const evidenceHash = String(body.evidenceHash || "");
        const { wallet, coreWrite, coreAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);
        const tx = await coreWrite.createDispute(taskId, participant, reason, evidenceHash);
        const receipt = await tx.wait();
        const evt = extractEventArgs(receipt, coreWrite, "DisputeCreated");
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, core: coreAddr },
          taskId,
          participant,
          stateChange: {
            initiator: evt ? String(evt.initiator) : fromAddress,
            reason,
            evidenceHash,
          },
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "dispute.resolve") {
        const body = parsedBody;
        if (!body || typeof body !== "object") throw new Error("dispute.resolve requires --body JSON.");
        const taskId = Number(body.taskId ?? args["task-id"] ?? args.taskId);
        const disputeIndex = Number(body.disputeIndex);
        const hunterWins = Boolean(body.hunterWins);
        const resolutionReason = String(body.resolutionReason || "");
        const slash = Boolean(body.slash);
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error("dispute.resolve requires valid taskId.");
        if (!Number.isFinite(disputeIndex) || disputeIndex < 0) throw new Error("dispute.resolve requires disputeIndex.");
        const { wallet, coreWrite, coreAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);
        const tx = await coreWrite.resolveDispute(taskId, disputeIndex, hunterWins, resolutionReason, slash);
        const receipt = await tx.wait();
        const evt = extractEventArgs(receipt, coreWrite, "DisputeResolved");
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, core: coreAddr },
          taskId,
          disputeIndex,
          stateChange: {
            hunterWins,
            resolutionReason,
            slash,
            resolver: evt ? String(evt.resolver) : fromAddress,
            payoutAmountWei: evt ? String(evt.payoutAmount) : null,
          },
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (
        command === "task.cancel" ||
        command === "task.pause" ||
        command === "task.resume" ||
        command === "task.end" ||
        command === "task.withdraw-timeout"
      ) {
        const taskId = Number(args["task-id"] || args.taskId);
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error(`${command} requires --task-id.`);

        const { coreRead, coreWrite, wallet, coreAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);
        const row = await coreRead.tasks(taskId);
        const taskType = Number(row.taskType);
        const preTask = simplifyTaskState(row);

        let tx;
        if (command === "task.cancel") tx = await coreWrite.cancelTask(taskId);
        else if (command === "task.end") tx = await coreWrite.endTask(taskId);
        else if (command === "task.pause") tx = await coreWrite.pauseTask(taskId);
        else if (command === "task.resume") tx = await coreWrite.unpauseTask(taskId);
        else tx = await coreWrite.withdrawOnReviewTimeout(taskId);

        const receipt = await tx.wait();
        const postRow = await coreRead.tasks(taskId);
        const postTask = simplifyTaskState(postRow);
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, core: coreAddr },
          taskId,
          taskType,
          stateChange: { preTask, postTask },
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "bid.submit") {
        const taskId = Number(args["task-id"] || args.taskId);
        const proposal = args.proposal;
        const contactInfo = args.contact || args["contact-info"];
        const amountHuman = args.amount || args["bid-amount"];
        const decimals = args.decimals != null ? Number(args.decimals) : 18;
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error("bid.submit requires --task-id.");
        if (!proposal || !contactInfo) throw new Error("bid.submit requires --proposal and --contact.");
        if (!amountHuman) throw new Error("bid.submit requires --amount (or --bid-amount).");
        if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error("Invalid --decimals.");

        const { coreRead, bidding, wallet, coreAddr, biddingAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);

        const row = await coreRead.tasks(taskId);
        const taskType = Number(row.taskType);
        if (taskType !== 1) throw new Error(`Task ${taskId} is not a bidding task (taskType=${taskType}).`);

        const bountyPerUser = BigInt(row.bountyPerUser.toString());
        const minPct = BigInt((await bidding.minBidPercent()).toString());
        const maxBid = bountyPerUser;
        const minBid = (maxBid * minPct) / 100n;
        const bidAmountWei = ethers.parseUnits(String(amountHuman), decimals);
        if (bidAmountWei < minBid) {
          throw new Error(`Bid too low. min=${minBid.toString()} wei, got=${bidAmountWei.toString()} wei.`);
        }
        if (bidAmountWei > maxBid) {
          throw new Error(`Bid too high. max=${maxBid.toString()} wei, got=${bidAmountWei.toString()} wei.`);
        }

        const tx = await bidding.submitBid(taskId, bidAmountWei, String(proposal), String(contactInfo));
        const receipt = await tx.wait();
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, core: coreAddr, bidding: biddingAddr },
          taskId,
          bidAmountWei: bidAmountWei.toString(),
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "bid.cancel") {
        const taskId = Number(args["task-id"] || args.taskId);
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error("bid.cancel requires --task-id.");
        const { bidding, wallet, biddingAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);
        const tx = await bidding.cancelBid(taskId);
        const receipt = await tx.wait();
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, bidding: biddingAddr },
          taskId,
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "bid.select-winner") {
        const taskId = Number(args["task-id"] || args.taskId);
        const bidder = args.bidder || args.winner || args.address;
        if (!Number.isFinite(taskId) || taskId <= 0) throw new Error("bid.select-winner requires --task-id.");
        if (!bidder || !ethers.isAddress(String(bidder))) throw new Error("bid.select-winner requires --bidder <address>.");
        const { bidding, wallet, biddingAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);
        const tx = await bidding.selectBidder(taskId, String(bidder));
        const receipt = await tx.wait();
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, bidding: biddingAddr },
          taskId,
          bidder: String(bidder),
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      if (command === "referral.bind") {
        const body = parsedBody || {};
        const inviterRaw = body.inviter || body.inviterAddress || args.inviter || args["inviter-address"];
        if (!inviterRaw) throw new Error("referral.bind requires --inviter <address>.");
        const inviter = normalizeAddress(inviterRaw, "inviter");
        const { wallet, referralWrite, referralAddr, rpcUrl, fromAddress } = await chainContracts(cfg, args);
        const tx = await referralWrite.bindInviter(inviter);
        const receipt = await tx.wait();
        printOk({
          command,
          success: true,
          chain: { rpcUrl, from: fromAddress, referral: referralAddr },
          stateChange: { inviter },
          txHash: receipt.hash,
          status: receipt.status,
        });
        process.exit(0);
      }

      throw new Error(`Unknown chain command: ${command}`);
    }

    if (!cfg.baseUrl) {
      throw new Error("Missing SOCIAL_API_BASE_URL (required for non-chain commands).");
    }

    if (command === "auth.nonce") {
      const address = args.address || args.wallet;
      const endpoint = `${cfg.baseUrl}${cfg.noncePath}`;
      const response = await requestWithShape(
        client,
        "get",
        cfg.noncePath,
        undefined,
        undefined,
        address ? { address } : undefined
      );
      printOk({ command, endpoint, success: true, data: response.data });
      process.exit(0);
    }

    if (command === "auth.login") {
      const username = args.username || process.env.SOCIAL_USERNAME;
      const password = args.password || process.env.SOCIAL_PASSWORD;
      const loginBody = parsedBody;
      if (!loginBody && (!username || !password)) {
        throw new Error(
          "Missing login payload. Provide --body JSON or --username/--password."
        );
      }
      const endpoint = `${cfg.baseUrl}${cfg.loginPath}`;
      const response = await withRetry(() =>
        client.post(cfg.loginPath, loginBody || { username, password })
      );
      const token = extractToken(response.data);
      if (!token) {
        throw new Error("Login succeeded but token not found in response.");
      }
      saveSession(token, cfg.baseUrl);
      printOk({
        command,
        endpoint,
        success: true,
        token: maskToken(token),
        sessionFile: path.relative(ROOT_DIR, SESSION_FILE),
      });
      process.exit(0);
    }

    if (command === "message.send" && !parsedBody) {
      const senderRaw = args.sender || args.from || args["from-address"] || args.wallet;
      const receiverRaw = args.receiver || args.to || args["to-address"] || args.peer;
      const taskIdRaw = args["task-id"] || args.taskId;
      const content = args.content || args.message;
      const type = args.type || "text";
      if (!senderRaw || !receiverRaw || !taskIdRaw || !content) {
        throw new Error(
          "message.send requires sender/receiver/taskId/content. Use --body JSON or flags: --sender --receiver --task-id --content."
        );
      }
      const sender = normalizeAddress(senderRaw, "sender");
      const receiver = lowerHexAddress(receiverRaw, "receiver");
      const senderLower = sender.toLowerCase();
      const body = {
        taskId: String(taskIdRaw),
        task_id: String(taskIdRaw),
        sender,
        from_address: sender,
        wallet: senderLower,
        receiver,
        content: String(content),
        type: String(type),
      };
      const endpoint = `${cfg.baseUrl}${cfg.messagePath}`;
      const token = requireAuthToken(args);
      const response = await requestWithShape(client, "post", cfg.messagePath, body, token);
      printOk({ command, endpoint, success: true, status: response.status, data: response.data });
      process.exit(0);
    }

    if (command === "message.conversations") {
      const addressRaw = args.address || args.wallet || args.sender;
      if (!addressRaw) {
        throw new Error("message.conversations requires --address (or --wallet).");
      }
      const address = normalizeAddress(addressRaw, "address");
      const query = {
        address,
        wallet: address.toLowerCase(),
        sender: address,
        conversations: 1,
      };
      const endpoint = `${cfg.baseUrl}${cfg.conversationsPath}`;
      const token = requireAuthToken(args);
      const response = await requestWithShape(client, "get", cfg.conversationsPath, undefined, token, query);
      printOk({ command, endpoint, success: true, status: response.status, data: response.data });
      process.exit(0);
    }

    if (command === "message.history" && !parsedQuery) {
      const taskIdRaw = args["task-id"] || args.taskId;
      const peerRaw = args.peer || args.to || args.receiver;
      const addressRaw = args.address || args.wallet || args.sender;
      const sinceRaw = args.since != null ? args.since : 0;
      if (!taskIdRaw || !peerRaw || !addressRaw) {
        throw new Error(
          "message.history requires --task-id --peer --address. Use --query/--query-file to override."
        );
      }
      const address = normalizeAddress(addressRaw, "address");
      const query = {
        taskId: String(taskIdRaw),
        task_id: String(taskIdRaw),
        address,
        wallet: address.toLowerCase(),
        peer: lowerHexAddress(peerRaw, "peer"),
        since: Number(sinceRaw) || 0,
      };
      const endpoint = `${cfg.baseUrl}${cfg.messagePath}`;
      const token = requireAuthToken(args);
      const response = await requestWithShape(client, "get", cfg.messagePath, undefined, token, query);
      printOk({ command, endpoint, success: true, status: response.status, data: response.data });
      process.exit(0);
    }

    if (command === "message.read" && !parsedBody) {
      const taskIdRaw = args["task-id"] || args.taskId;
      const peerRaw = args.peer || args.to || args.receiver;
      const walletRaw = args.wallet || args.address || args.sender;
      const lastReadIdRaw = args["last-read-id"] || args.lastReadId;
      if (!taskIdRaw || !peerRaw || !walletRaw || !lastReadIdRaw) {
        throw new Error(
          "message.read requires --task-id --peer --wallet --last-read-id. Use --body/--body-file to override."
        );
      }
      const wallet = lowerHexAddress(walletRaw, "wallet");
      const body = {
        action: "mark-read",
        wallet,
        taskId: String(taskIdRaw),
        task_id: String(taskIdRaw),
        peer: lowerHexAddress(peerRaw, "peer"),
        lastReadId: Number(lastReadIdRaw),
      };
      if (!Number.isFinite(body.lastReadId) || body.lastReadId <= 0) {
        throw new Error("message.read lastReadId must be a positive number.");
      }
      const endpoint = `${cfg.baseUrl}${cfg.messagePath}`;
      const token = requireAuthToken(args);
      const response = await requestWithShape(client, "post", cfg.messagePath, body, token);
      printOk({ command, endpoint, success: true, status: response.status, data: response.data });
      process.exit(0);
    }

    if (command === "api.call") {
      const method = (args.method || "get").toLowerCase();
      const dynamicPath = args.path;
      if (!dynamicPath) {
        throw new Error("api.call requires --path.");
      }
      const body = parsedBody;
      const query = parsedQuery;
      const token = args.auth ? requireAuthToken(args) : undefined;
      const endpoint = `${cfg.baseUrl}${dynamicPath}`;
      const response = await requestWithShape(client, method, dynamicPath, body, token, query);
      printOk({
        command,
        endpoint,
        success: true,
        status: response.status,
        data: response.data,
      });
      process.exit(0);
    }

    if (
      command === "profile.records.employer" ||
      command === "profile.records.deposit" ||
      command === "profile.records.reward"
    ) {
      const addressRaw = args.address || args.wallet || args.user || args.participant;
      if (!addressRaw) throw new Error(`${command} requires --address.`);
      const address = normalizeAddress(addressRaw, "address");
      const page = Number(args.page || 1);
      const limit = Number(args.limit || 30);
      if (!Number.isFinite(page) || page < 1) throw new Error("Invalid --page.");
      if (!Number.isFinite(limit) || limit < 1) throw new Error("Invalid --limit.");
      let query;
      if (command === "profile.records.employer") {
        query = {
          table: "sj_chain_transfer_logs",
          page,
          limit,
          sort_by: "record_id",
          sort_order: "desc",
          related_user: address,
          ...(args.token ? { token: String(args.token).toLowerCase() } : {}),
          ...(args["record-type"] ? { record_type: String(args["record-type"]) } : {}),
        };
      } else if (command === "profile.records.deposit") {
        query = {
          table: "sj_user_deposit_logs",
          page,
          limit,
          sort_by: "record_id",
          sort_order: "desc",
          user: address,
          ...(args.token ? { token: String(args.token).toLowerCase() } : {}),
          ...(args.action ? { action: String(args.action).toLowerCase() } : {}),
        };
      } else {
        query = {
          table: "sj_task_reward_logs",
          page,
          limit,
          sort_by: "id",
          sort_order: "desc",
          participant: address,
          ...(args["token-address"] ? { token_address: String(args["token-address"]).toLowerCase() } : {}),
          ...(args["status-text"] ? { status_text: String(args["status-text"]).toLowerCase() } : {}),
        };
      }
      const endpoint = `${cfg.baseUrl}${cfg.chainQueryPath}`;
      const response = await requestWithShape(client, "get", cfg.chainQueryPath, undefined, undefined, query);
      printOk({ command, endpoint, success: true, status: response.status, data: response.data });
      process.exit(0);
    }

    if (command === "chain.contracts") {
      const q = {};
      if (parsedQuery && typeof parsedQuery === "object") {
        Object.assign(q, parsedQuery);
      }
      if (q.with_chain == null && q.withChain != null) {
        q.with_chain = Number(q.withChain);
        delete q.withChain;
      }
      if (q.with_chain == null) {
        const wcRaw = args["with-chain"] ?? args.withChain;
        if (wcRaw === undefined || wcRaw === true || wcRaw === "") {
          q.with_chain = 1;
        } else {
          q.with_chain = Number(wcRaw);
        }
      }
      const response = await requestWithShape(
        client,
        "get",
        cfg.chainContractsPath,
        undefined,
        undefined,
        q
      );
      printOk({
        command,
        endpoint: `${cfg.baseUrl}${cfg.chainContractsPath}`,
        success: true,
        status: response.status,
        data: response.data,
        note:
          "shangjinapi ChainDataController::contracts — data.addresses 为后端 contracts.addresses；with_chain=1 时含 chainId/rpcUrl。可据此核对 niuma-bounty/.env.social-ops 中 SOCIAL_*_CONTRACT_ADDRESS（链上交易仍以 Registry 解析为准时可与 wallet.can-accept 交叉验证）。",
      });
      process.exit(0);
    }

    const body = parsedBody;
    const query = parsedQuery;
    const token = spec.auth ? requireAuthToken(args) : undefined;

    let apiPath = spec.path;
    if (spec.pathTemplate) {
      if (command === "task.detail") {
        const taskId = args["task-id"] || args.taskId;
        if (!taskId) throw new Error("task.detail requires --task-id.");
        apiPath = spec.pathTemplate.replace("{taskId}", encodeURIComponent(taskId));
      }
    }

    const endpoint = `${cfg.baseUrl}${apiPath}`;
    const response = await requestWithShape(
      client,
      spec.method,
      apiPath,
      body,
      token,
      query
    );
    printOk({
      command,
      endpoint,
      success: true,
      status: response.status,
      data: response.data,
    });
    process.exit(0);
  } catch (error) {
    const formatted = error.isAxiosError ? formatAxiosError(error) : { message: error.message };
    console.error(
      JSON.stringify(
        {
          command,
          success: false,
          error: formatted,
          hint: "Check endpoint mapping, payload schema, credentials, role permissions, and token validity.",
        },
        null,
        2
      )
    );
    process.exit(1);
  }
}

run();
