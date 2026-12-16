import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { Platform, PostStatus, PrismaClient } from '../dist/generated/prisma/client.js';
import { deriveEncryptionKey, encryptToken } from '../dist/social/utils/crypto.util.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const TARGET_USER_ID = process.env.DEMO_USER_ID?.trim() || 'cmxpt6eko000202p2j6v33slf';
const DEMO_THREAD_PREFIX = 'demo-seed-';
const DAY_MS = 86_400_000;

interface DemoAccountSpec {
  platform: Platform;
  providerId: string;
  name: string;
  email: string;
}

const DEMO_ACCOUNTS: readonly DemoAccountSpec[] = [
  {
    platform: Platform.LINKEDIN,
    providerId: 'demo-linkedin-aayeshol',
    name: 'Aayeshol Studio',
    email: 'studio@aayeshol.demo',
  },
  {
    platform: Platform.INSTAGRAM,
    providerId: 'demo-instagram-aayeshol',
    name: '@aayeshol.studio',
    email: 'studio@aayeshol.demo',
  },
  {
    platform: Platform.YOUTUBE,
    providerId: 'demo-youtube-aayeshol',
    name: 'Aayeshol Labs',
    email: 'studio@aayeshol.demo',
  },
];

interface PublishedSeedTemplate {
  platform: Platform;
  daysAgo: number;
  hourUtc: number;
  title: string | null;
  content: string;
  mediaType: string;
  likesCount: number;
  commentsCount: number;
  sharesCount: number | null;
  savesCount: number | null;
  viewCount: number;
}

const PUBLISHED_POSTS: readonly PublishedSeedTemplate[] = [
  // Week 1 (Days -60 to -56): Foundation
  {
    platform: Platform.LINKEDIN,
    daysAgo: 60,
    hourUtc: 4,
    title: 'Why Most SaaS Onboarding Drops 60% of Users on Day 1',
    content:
      '<p>Most SaaS onboarding fails before the first aha-moment. We cut setup from 7 steps to 2 and saw activation jump 34% in two weeks.</p><p>Key lesson: ship value before asking for configuration.</p>',
    mediaType: 'POST',
    likesCount: 86,
    commentsCount: 12,
    sharesCount: 8,
    savesCount: null,
    viewCount: 2240,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 60,
    hourUtc: 9,
    title: null,
    content:
      '<p>3 micro-interactions that make a dark-mode dashboard feel 10x faster without touching backend latency. Save this for your next UI sprint.</p>',
    mediaType: 'CAROUSEL',
    likesCount: 195,
    commentsCount: 17,
    sharesCount: 21,
    savesCount: 62,
    viewCount: 3480,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 58,
    hourUtc: 11,
    title: '60-Second Postgres Indexing Trick That Cut Queries by 80%',
    content:
      '<p>Composite indexes in PostgreSQL + Prisma 7 explained in under 60 seconds. #shorts</p>',
    mediaType: 'SHORT',
    likesCount: 285,
    commentsCount: 19,
    sharesCount: null,
    savesCount: null,
    viewCount: 4920,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 58,
    hourUtc: 5,
    title: 'How We Structure Monorepo Types Across NestJS & Next.js',
    content:
      '<p>Sharing strict TypeScript contracts via a single workspace package eliminated 90% of API mismatch bugs before they ever hit staging.</p>',
    mediaType: 'POST',
    likesCount: 104,
    commentsCount: 15,
    sharesCount: 11,
    savesCount: null,
    viewCount: 2780,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 56,
    hourUtc: 13,
    title: null,
    content:
      '<p>OLED #000000 vs muddy dark gray — why contrast discipline makes analytics charts pop.</p>',
    mediaType: 'IMAGE',
    likesCount: 228,
    commentsCount: 21,
    sharesCount: 26,
    savesCount: 74,
    viewCount: 4120,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 56,
    hourUtc: 10,
    title: 'Setting Up Prisma 7 Driver Adapters with Neon PostgreSQL',
    content:
      '<p>Step-by-step walkthrough of connection pooling and edge-ready queries in NestJS 11.</p>',
    mediaType: 'VIDEO_POST',
    likesCount: 310,
    commentsCount: 24,
    sharesCount: null,
    savesCount: null,
    viewCount: 5650,
  },

  // Week 2 (Days -53 to -49)
  {
    platform: Platform.LINKEDIN,
    daysAgo: 53,
    hourUtc: 4,
    title: 'Queue-Driven Publishing vs Cron Jobs at Scale',
    content:
      '<p>Cron jobs silently drop retries when workers restart. Moving scheduled publishing to BullMQ + Redis gave us idempotent retries and zero missed slots.</p>',
    mediaType: 'POST',
    likesCount: 138,
    commentsCount: 19,
    sharesCount: 15,
    savesCount: null,
    viewCount: 3640,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 53,
    hourUtc: 12,
    title: null,
    content:
      '<p>Behind the scenes: turning a 10-minute product walkthrough into a 35-second high-retention Reel.</p>',
    mediaType: 'REEL',
    likesCount: 294,
    commentsCount: 25,
    sharesCount: 34,
    savesCount: 88,
    viewCount: 5890,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 51,
    hourUtc: 11,
    title: 'Building Multi-Agent AI Pipelines with Vercel AI SDK',
    content:
      '<p>Full architecture breakdown: Priority 1 Tone DNA synthesis, parallel platform copywriters, and deterministic scheduling.</p>',
    mediaType: 'VIDEO_POST',
    likesCount: 380,
    commentsCount: 31,
    sharesCount: null,
    savesCount: null,
    viewCount: 7100,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 51,
    hourUtc: 6,
    title: '2-Step OTP Auth Without Friction: What Actually Works',
    content:
      '<p>Short-lived 8m JWTs paired with Redis-backed challenge IDs keep auth fast while blocking credential stuffing.</p>',
    mediaType: 'POST',
    likesCount: 156,
    commentsCount: 22,
    sharesCount: 18,
    savesCount: null,
    viewCount: 4180,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 49,
    hourUtc: 9,
    title: null,
    content: '<p>Swipe through our 5-rule checklist before shipping any new dashboard card.</p>',
    mediaType: 'CAROUSEL',
    likesCount: 345,
    commentsCount: 28,
    sharesCount: 41,
    savesCount: 109,
    viewCount: 6750,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 49,
    hourUtc: 14,
    title: 'Why OAuth Refresh Tokens Fail Silently in Production #shorts',
    content:
      '<p>Always set access_type=offline and prompt=consent or users lose refresh tokens on reconnect. #shorts</p>',
    mediaType: 'SHORT',
    likesCount: 430,
    commentsCount: 33,
    sharesCount: null,
    savesCount: null,
    viewCount: 8420,
  },

  // Week 3 (Days -46 to -42)
  {
    platform: Platform.LINKEDIN,
    daysAgo: 46,
    hourUtc: 4,
    title: 'Stop Writing Generic AI Prompts — Use Voice Fingerprints',
    content:
      '<p>Audience fatigue happens when every post sounds like default LLM copy. Feeding 3 real writing samples into Tone DNA changes everything.</p>',
    mediaType: 'POST',
    likesCount: 192,
    commentsCount: 27,
    sharesCount: 23,
    savesCount: null,
    viewCount: 5180,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 46,
    hourUtc: 13,
    title: null,
    content:
      '<p>Clean OLED black (#000000) + restrained orange accents = timeless SaaS UI. Swipe for the exact token palette.</p>',
    mediaType: 'CAROUSEL',
    likesCount: 420,
    commentsCount: 32,
    sharesCount: 48,
    savesCount: 134,
    viewCount: 8150,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 44,
    hourUtc: 10,
    title: 'Redis Caching Patterns Every SaaS Backend Needs #shorts',
    content:
      '<p>Session lookup in <2ms with automatic PostgreSQL fallback when keys expire. #shorts</p>',
    mediaType: 'SHORT',
    likesCount: 495,
    commentsCount: 38,
    sharesCount: null,
    savesCount: null,
    viewCount: 9600,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 44,
    hourUtc: 5,
    title: 'Zero-Bloat Media Streaming from Google Drive to Social APIs',
    content:
      '<p>Instead of buffering 100MB videos in Node memory, we stream chunks via TTL storage straight to Meta and YouTube upload endpoints.</p>',
    mediaType: 'POST',
    likesCount: 218,
    commentsCount: 31,
    sharesCount: 27,
    savesCount: null,
    viewCount: 5940,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 42,
    hourUtc: 11,
    title: null,
    content:
      '<p>Day-in-the-life shipping AI Studio v2: from raw Drive clip to 3 scheduled platform posts in 45 seconds.</p>',
    mediaType: 'REEL',
    likesCount: 498,
    commentsCount: 39,
    sharesCount: 59,
    savesCount: 156,
    viewCount: 9840,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 42,
    hourUtc: 15,
    title: 'How We Built Idempotent Retry Logic for Failed Social Posts',
    content:
      '<p>Preventing duplicate DB rows and race conditions during concurrent publish retries.</p>',
    mediaType: 'VIDEO_POST',
    likesCount: 540,
    commentsCount: 44,
    sharesCount: null,
    savesCount: null,
    viewCount: 10800,
  },

  // Week 4 (Days -39 to -35): Compounding traction
  {
    platform: Platform.LINKEDIN,
    daysAgo: 39,
    hourUtc: 4,
    title: 'What 30 Days of Consistent Multi-Platform Publishing Taught Us',
    content:
      '<p>Distribution compounds faster than features. Publishing 3x/week across LinkedIn, Instagram, and YouTube tripled inbound demo requests.</p>',
    mediaType: 'POST',
    likesCount: 265,
    commentsCount: 38,
    sharesCount: 31,
    savesCount: null,
    viewCount: 7340,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 39,
    hourUtc: 12,
    title: null,
    content: '<p>The 4-second hook rule for Instagram Reels — tested across 20 product demos.</p>',
    mediaType: 'REEL',
    likesCount: 575,
    commentsCount: 45,
    sharesCount: 71,
    savesCount: 184,
    viewCount: 11900,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 37,
    hourUtc: 11,
    title: 'Next.js 16 App Router + TanStack Query v5 Best Practices',
    content:
      '<p>Server hydration, optimistic updates, and clean query key factories in production.</p>',
    mediaType: 'VIDEO_POST',
    likesCount: 620,
    commentsCount: 51,
    sharesCount: null,
    savesCount: null,
    viewCount: 13200,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 37,
    hourUtc: 5,
    title: 'Why We Replaced 14 Generic KPI Cards With One Activity Heatmap',
    content:
      '<p>Vanity counters create noise. A 12-month publishing heatmap + live channel health tells you everything in 2 seconds.</p>',
    mediaType: 'POST',
    likesCount: 312,
    commentsCount: 42,
    sharesCount: 36,
    savesCount: null,
    viewCount: 8450,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 35,
    hourUtc: 9,
    title: null,
    content: '<p>Carousel: 6 typography mistakes that make developer SaaS apps look amateur.</p>',
    mediaType: 'CAROUSEL',
    likesCount: 640,
    commentsCount: 48,
    sharesCount: 78,
    savesCount: 212,
    viewCount: 13600,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 35,
    hourUtc: 13,
    title: 'AES-256-GCM OAuth Token Vault in NestJS #shorts',
    content:
      '<p>Never store social access tokens in plaintext. Here is our 25-line crypto utility. #shorts</p>',
    mediaType: 'SHORT',
    likesCount: 710,
    commentsCount: 56,
    sharesCount: null,
    savesCount: null,
    viewCount: 15400,
  },

  // Week 5 (Days -32 to -28)
  {
    platform: Platform.LINKEDIN,
    daysAgo: 32,
    hourUtc: 4,
    title: '5 Engineering Decisions That Kept Our AI Pipeline Under 6 Seconds',
    content:
      '<p>1. Parallel platform agents via Promise.allSettled<br>2. Deterministic TS scheduler (0 LLM tokens)<br>3. Key-pool rotation on 429s<br>4. Bounded media streaming</p>',
    mediaType: 'POST',
    likesCount: 370,
    commentsCount: 49,
    sharesCount: 46,
    savesCount: null,
    viewCount: 10900,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 32,
    hourUtc: 14,
    title: null,
    content:
      '<p>How we automate 14 days of Reels, Carousels, and YouTube Shorts in 8 minutes flat.</p>',
    mediaType: 'REEL',
    likesCount: 730,
    commentsCount: 54,
    sharesCount: 89,
    savesCount: 245,
    viewCount: 15800,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 30,
    hourUtc: 10,
    title: 'Stop Polling APIs — Use BullMQ Delayed Jobs Instead #shorts',
    content:
      '<p>Why database polling burns CPU and how BullMQ delayed jobs scale to millions of scheduled posts. #shorts</p>',
    mediaType: 'SHORT',
    likesCount: 840,
    commentsCount: 67,
    sharesCount: null,
    savesCount: null,
    viewCount: 18900,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 30,
    hourUtc: 5,
    title: 'Designing Calm Error States That Users Actually Trust',
    content:
      '<p>Replacing raw stack traces with actionable, human-readable error codes cut our support tickets in half.</p>',
    mediaType: 'POST',
    likesCount: 398,
    commentsCount: 53,
    sharesCount: 44,
    savesCount: null,
    viewCount: 11600,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 28,
    hourUtc: 10,
    title: null,
    content:
      '<p>The exact content repurposing loop: 1 YouTube video -> 1 LinkedIn deep dive -> 2 Instagram Reels.</p>',
    mediaType: 'CAROUSEL',
    likesCount: 820,
    commentsCount: 62,
    sharesCount: 104,
    savesCount: 288,
    viewCount: 17900,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 28,
    hourUtc: 12,
    title: 'Real-Time Analytics Sync Across YouTube, Meta & LinkedIn',
    content:
      '<p>How we aggregate views, watch time, saves, and impressions into one unified dashboard.</p>',
    mediaType: 'VIDEO_POST',
    likesCount: 910,
    commentsCount: 72,
    sharesCount: null,
    savesCount: null,
    viewCount: 21400,
  },

  // Week 6 (Days -25 to -21)
  {
    platform: Platform.LINKEDIN,
    daysAgo: 25,
    hourUtc: 4,
    title: 'Design System Discipline: Why Fewer Colors Convert Better',
    content:
      '<p>Removing decorative gradients and limiting accent colors to clear status signals immediately improved dashboard scanability and user trust.</p>',
    mediaType: 'POST',
    likesCount: 465,
    commentsCount: 59,
    sharesCount: 54,
    savesCount: null,
    viewCount: 13400,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 25,
    hourUtc: 13,
    title: null,
    content:
      '<p>Zero-latency Google Drive to Instagram Reels streaming — no bloated server disks, just clean signed streams.</p>',
    mediaType: 'REEL',
    likesCount: 960,
    commentsCount: 74,
    sharesCount: 126,
    savesCount: 334,
    viewCount: 22100,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 23,
    hourUtc: 11,
    title: 'How We Cut LLM API Costs by 70% With Key-Pool Rotation #shorts',
    content:
      '<p>Smart fallback cascades across Gemini and OpenRouter without dropping a single user request. #shorts</p>',
    mediaType: 'SHORT',
    likesCount: 1080,
    commentsCount: 84,
    sharesCount: null,
    savesCount: null,
    viewCount: 25600,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 23,
    hourUtc: 5,
    title: 'Why Creators Abandon Scheduling Tools (And How We Fixed It)',
    content:
      '<p>Creators hate switching between 5 tabs for captions, Drive assets, and previews. Bringing live platform card previews into one studio changed retention.</p>',
    mediaType: 'POST',
    likesCount: 510,
    commentsCount: 64,
    sharesCount: 61,
    savesCount: null,
    viewCount: 14900,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 21,
    hourUtc: 11,
    title: null,
    content: '<p>Save this: 5 high-converting carousel cover templates for technical founders.</p>',
    mediaType: 'CAROUSEL',
    likesCount: 1120,
    commentsCount: 81,
    sharesCount: 142,
    savesCount: 378,
    viewCount: 25400,
  },

  // Week 7 (Days -18 to -14): Breakout growth
  {
    platform: Platform.YOUTUBE,
    daysAgo: 18,
    hourUtc: 10,
    title: 'How We Built a Production AI Social Media SaaS from Scratch',
    content:
      '<p>Full walkthrough of Aayeshol v2: 2-step OTP auth, AES-256-GCM OAuth vault, multi-provider AI studio, and live analytics.</p>',
    mediaType: 'VIDEO_POST',
    likesCount: 1290,
    commentsCount: 98,
    sharesCount: null,
    savesCount: null,
    viewCount: 31200,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 18,
    hourUtc: 4,
    title: 'The Hidden Cost of Unbounded Retry Loops in Background Workers',
    content:
      '<p>Exponential backoff with jitter + dead-letter alerts keeps Redis queues healthy even when third-party social APIs go down.</p>',
    mediaType: 'POST',
    likesCount: 565,
    commentsCount: 71,
    sharesCount: 68,
    savesCount: null,
    viewCount: 16400,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 16,
    hourUtc: 13,
    title: null,
    content:
      '<p>Watch our AI Studio turn a single YouTube link into 3 platform-native posts in real time.</p>',
    mediaType: 'REEL',
    likesCount: 1340,
    commentsCount: 96,
    sharesCount: 175,
    savesCount: 432,
    viewCount: 30800,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 16,
    hourUtc: 12,
    title: '3-Line Zod Pattern for Bulletproof API Contracts #shorts',
    content:
      '<p>Validate every response envelope at the boundary so UI crashes become impossible. #shorts</p>',
    mediaType: 'SHORT',
    likesCount: 1460,
    commentsCount: 108,
    sharesCount: null,
    savesCount: null,
    viewCount: 34900,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 14,
    hourUtc: 5,
    title: 'Your Best Posts Are Your Best Prompts',
    content:
      '<p>Instead of starting from a blank prompt, feed your top 1% posts back into your AI workflow as Tone DNA. Consistency becomes effortless.</p>',
    mediaType: 'POST',
    likesCount: 640,
    commentsCount: 82,
    sharesCount: 79,
    savesCount: null,
    viewCount: 18600,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 14,
    hourUtc: 9,
    title: null,
    content:
      '<p>Weekly analytics breakdown: why saves matter 3x more than likes for Instagram organic reach.</p>',
    mediaType: 'CAROUSEL',
    likesCount: 1480,
    commentsCount: 112,
    sharesCount: 194,
    savesCount: 486,
    viewCount: 33900,
  },

  // Week 8 (Days -11 to -7)
  {
    platform: Platform.YOUTUBE,
    daysAgo: 11,
    hourUtc: 11,
    title: 'Shipping Instagram Carousels & Reels via Meta Graph API v22',
    content:
      '<p>Handling container polling, aspect-ratio validation, and permalink lookup cleanly in NestJS.</p>',
    mediaType: 'VIDEO_POST',
    likesCount: 1620,
    commentsCount: 124,
    sharesCount: null,
    savesCount: null,
    viewCount: 39400,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 11,
    hourUtc: 4,
    title: 'How Token Auto-Refresh Eliminated 100% of Expired Publish Failures',
    content:
      '<p>Proactive 6-hour token sweeps with encrypted rotation mean creators never wake up to a missed morning post.</p>',
    mediaType: 'POST',
    likesCount: 710,
    commentsCount: 89,
    sharesCount: 85,
    savesCount: null,
    viewCount: 20800,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 9,
    hourUtc: 13,
    title: null,
    content:
      '<p>Behind our 45k-view Reel: lighting, pacing, and the exact caption framework we used.</p>',
    mediaType: 'REEL',
    likesCount: 1740,
    commentsCount: 129,
    sharesCount: 218,
    savesCount: 540,
    viewCount: 39600,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 9,
    hourUtc: 15,
    title: '3-Second Hook Formula That Tripled Our Retention #shorts',
    content:
      '<p>Lead with the concrete outcome, show the visual proof in frame 1, and cut the intro fluff. #shorts</p>',
    mediaType: 'SHORT',
    likesCount: 1980,
    commentsCount: 138,
    sharesCount: null,
    savesCount: null,
    viewCount: 48200,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 7,
    hourUtc: 5,
    title: 'Why Top Creators Treat Their Content Calendar Like a CI/CD Pipeline',
    content:
      '<p>Draft -> AI Review -> Scheduled Queue -> Live Telemetry. Predictable systems beat bursts of inspiration every single time.</p>',
    mediaType: 'POST',
    likesCount: 790,
    commentsCount: 96,
    sharesCount: 94,
    savesCount: null,
    viewCount: 22900,
  },

  // Week 9 (Days -4 to -2): Peak momentum
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 4,
    hourUtc: 12,
    title: null,
    content:
      '<p>60 days of shipping in public: 44k+ reach on a single Carousel without spending $1 on ads.</p>',
    mediaType: 'CAROUSEL',
    likesCount: 1920,
    commentsCount: 142,
    sharesCount: 246,
    savesCount: 615,
    viewCount: 44600,
  },
  {
    platform: Platform.LINKEDIN,
    daysAgo: 4,
    hourUtc: 4,
    title: '60 Days of Automated Multi-Platform Growth: Full Numbers & Playbook',
    content:
      '<p>Two months, 3 days a week, zero missed slots. Here is the exact posting cadence and repurposing workflow that drove 25k+ LinkedIn impressions.</p>',
    mediaType: 'POST',
    likesCount: 880,
    commentsCount: 114,
    sharesCount: 108,
    savesCount: null,
    viewCount: 24800,
  },
  {
    platform: Platform.YOUTUBE,
    daysAgo: 2,
    hourUtc: 11,
    title: 'The Complete 2027 AI Content Engine Workflow #shorts',
    content:
      '<p>From Google Drive asset to YouTube Short, Instagram Reel, and LinkedIn post in one click. #shorts</p>',
    mediaType: 'SHORT',
    likesCount: 2480,
    commentsCount: 174,
    sharesCount: null,
    savesCount: null,
    viewCount: 68400,
  },
  {
    platform: Platform.INSTAGRAM,
    daysAgo: 2,
    hourUtc: 14,
    title: null,
    content:
      '<p>Thank you for 60 days of non-stop growth — next week we ship automated thread remixing.</p>',
    mediaType: 'REEL',
    likesCount: 2150,
    commentsCount: 158,
    sharesCount: 268,
    savesCount: 672,
    viewCount: 47200,
  },
];

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is missing in apps/api/.env');
  }

  const encryptionSecret =
    process.env.ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    'aayeshol-demo-fallback-encryption-key-32ch';
  const encryptionKey = deriveEncryptionKey(encryptionSecret);

  const pool = new Pool({ connectionString: databaseUrl });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    const user = await prisma.user.findUnique({
      where: { id: TARGET_USER_ID },
      select: { id: true, email: true, name: true },
    });

    if (!user) {
      throw new Error(
        `Target user "${TARGET_USER_ID}" was not found in PostgreSQL. Create/login the user first.`,
      );
    }

    // 1. Upsert lifetime-connected SocialAccount + SocialToken (tokenExpiry: null => Active forever)
    const accountIdByPlatform = new Map<Platform, string>();

    for (const spec of DEMO_ACCOUNTS) {
      const encryptedAccess = encryptToken(
        `demo-lifetime-token-${spec.platform.toLowerCase()}`,
        encryptionKey,
      );

      const account = await prisma.socialAccount.upsert({
        where: {
          provider_providerId: {
            provider: spec.platform,
            providerId: spec.providerId,
          },
        },
        update: {
          userId: user.id,
          name: spec.name,
          email: spec.email,
          tokenData: {
            upsert: {
              create: {
                accessToken: encryptedAccess,
                refreshToken: null,
                tokenExpiry: null,
              },
              update: {
                accessToken: encryptedAccess,
                refreshToken: null,
                tokenExpiry: null,
              },
            },
          },
        },
        create: {
          userId: user.id,
          provider: spec.platform,
          providerId: spec.providerId,
          name: spec.name,
          email: spec.email,
          tokenData: {
            create: {
              accessToken: encryptedAccess,
              refreshToken: null,
              tokenExpiry: null,
            },
          },
        },
      });

      accountIdByPlatform.set(spec.platform, account.id);
    }

    // 2. Replace any previous demo-seed-* posts for idempotency
    await prisma.socialPost.deleteMany({
      where: {
        userId: user.id,
        threadGroupId: { startsWith: DEMO_THREAD_PREFIX },
      },
    });

    const now = new Date();
    const postsToCreate: Array<{
      userId: string;
      accountId: string;
      platform: Platform;
      status: PostStatus;
      title: string | null;
      content: string;
      mediaUrls: string[];
      driveFileIds: string[];
      publishAt: Date | null;
      threadGroupId: string;
      threadOrder: number;
      externalPostId: string | null;
      externalUrl: string | null;
      failedReason: string | null;
      likesCount: number | null;
      commentsCount: number | null;
      sharesCount: number | null;
      savesCount: number | null;
      viewCount: number | null;
      mediaType: string | null;
      analyticsSyncedAt: Date | null;
      createdAt: Date;
    }> = [];

    // 2A. 2 months of high-growth PUBLISHED posts
    PUBLISHED_POSTS.forEach((tpl, idx) => {
      const accountId = accountIdByPlatform.get(tpl.platform);
      if (!accountId) return;

      const publishDate = new Date(now.getTime() - tpl.daysAgo * DAY_MS);
      publishDate.setUTCHours(tpl.hourUtc, 15, 0, 0);

      const extId = `demo-${tpl.platform.toLowerCase()}-${idx + 1}`;
      const extUrl =
        tpl.platform === Platform.YOUTUBE
          ? `https://www.youtube.com/watch?v=${extId}`
          : tpl.platform === Platform.INSTAGRAM
            ? `https://www.instagram.com/p/${extId}/`
            : `https://www.linkedin.com/feed/update/urn:li:share:${extId}`;

      postsToCreate.push({
        userId: user.id,
        accountId,
        platform: tpl.platform,
        status: PostStatus.PUBLISHED,
        title: tpl.title,
        content: tpl.content,
        mediaUrls: [],
        driveFileIds: [],
        publishAt: publishDate,
        threadGroupId: `${DEMO_THREAD_PREFIX}pub-${idx + 1}`,
        threadOrder: 0,
        externalPostId: extId,
        externalUrl: extUrl,
        failedReason: null,
        likesCount: tpl.likesCount,
        commentsCount: tpl.commentsCount,
        sharesCount: tpl.sharesCount,
        savesCount: tpl.savesCount,
        viewCount: tpl.viewCount,
        mediaType: tpl.mediaType,
        analyticsSyncedAt: now,
        createdAt: publishDate,
      });
    });

    // 2B. Upcoming SCHEDULED posts (next 1 to 10 days across all platforms & formats)
    const scheduledSpecs: Array<{
      platform: Platform;
      daysAhead: number;
      hourUtc: number;
      title: string | null;
      content: string;
      mediaType: string;
    }> = [
      {
        platform: Platform.LINKEDIN,
        daysAhead: 1,
        hourUtc: 4,
        title: 'How We Cut AI Studio Latency by 65%',
        content:
          '<p>Parallelizing Priority 2 platform agents and caching Tone DNA ingestion dropped generation times dramatically.</p>',
        mediaType: 'POST',
      },
      {
        platform: Platform.INSTAGRAM,
        daysAhead: 2,
        hourUtc: 13,
        title: null,
        content: '<p>3 hooks that doubled our Reel completion rate this month.</p>',
        mediaType: 'REEL',
      },
      {
        platform: Platform.YOUTUBE,
        daysAhead: 4,
        hourUtc: 11,
        title: '60-Second Guide to BullMQ Rate Limiting #shorts',
        content: '<p>Preventing 429 bursts on Meta & LinkedIn publishing queues. #shorts</p>',
        mediaType: 'SHORT',
      },
      {
        platform: Platform.INSTAGRAM,
        daysAhead: 5,
        hourUtc: 10,
        title: null,
        content: '<p>Carousel breakdown: our exact 2-month multi-platform content calendar.</p>',
        mediaType: 'CAROUSEL',
      },
      {
        platform: Platform.LINKEDIN,
        daysAhead: 7,
        hourUtc: 5,
        title: 'Why Deterministic Scheduling Beats LLM Guesswork',
        content:
          '<p>Using timezone-aware slot snapping keeps every post inside peak audience windows.</p>',
        mediaType: 'IMAGE',
      },
      {
        platform: Platform.YOUTUBE,
        daysAhead: 9,
        hourUtc: 14,
        title: 'Automating Multi-Platform Analytics in 2027',
        content: '<p>Full walkthrough of live YouTube, Instagram, and LinkedIn reporting.</p>',
        mediaType: 'VIDEO_POST',
      },
    ];

    scheduledSpecs.forEach((spec, idx) => {
      const accountId = accountIdByPlatform.get(spec.platform);
      if (!accountId) return;

      const schedDate = new Date(now.getTime() + spec.daysAhead * DAY_MS);
      schedDate.setUTCHours(spec.hourUtc, 30, 0, 0);

      postsToCreate.push({
        userId: user.id,
        accountId,
        platform: spec.platform,
        status: PostStatus.SCHEDULED,
        title: spec.title,
        content: spec.content,
        mediaUrls: [],
        driveFileIds: [],
        publishAt: schedDate,
        threadGroupId: `${DEMO_THREAD_PREFIX}sched-${idx + 1}`,
        threadOrder: 0,
        externalPostId: null,
        externalUrl: null,
        failedReason: null,
        likesCount: null,
        commentsCount: null,
        sharesCount: null,
        savesCount: null,
        viewCount: null,
        mediaType: spec.mediaType,
        analyticsSyncedAt: null,
        createdAt: now,
      });
    });

    // 2C. In-flight PUBLISHING posts (active queue items)
    const publishingSpecs: Array<{
      platform: Platform;
      title: string | null;
      content: string;
      mediaType: string;
    }> = [
      {
        platform: Platform.INSTAGRAM,
        title: null,
        content: '<p>Live demo: streaming 4K product teaser directly from Google Drive.</p>',
        mediaType: 'STORY',
      },
      {
        platform: Platform.YOUTUBE,
        title: 'Live Queue Worker Telemetry in Action #shorts',
        content: '<p>Watching BullMQ stream and publish in real time. #shorts</p>',
        mediaType: 'VIDEO',
      },
    ];

    publishingSpecs.forEach((spec, idx) => {
      const accountId = accountIdByPlatform.get(spec.platform);
      if (!accountId) return;

      postsToCreate.push({
        userId: user.id,
        accountId,
        platform: spec.platform,
        status: PostStatus.PUBLISHING,
        title: spec.title,
        content: spec.content,
        mediaUrls: [],
        driveFileIds: [],
        publishAt: now,
        threadGroupId: `${DEMO_THREAD_PREFIX}pubing-${idx + 1}`,
        threadOrder: 0,
        externalPostId: null,
        externalUrl: null,
        failedReason: null,
        likesCount: null,
        commentsCount: null,
        sharesCount: null,
        savesCount: null,
        viewCount: null,
        mediaType: spec.mediaType,
        analyticsSyncedAt: null,
        createdAt: now,
      });
    });

    // 2D. Ready-to-edit DRAFT posts
    const draftSpecs: Array<{
      platform: Platform;
      title: string | null;
      content: string;
      mediaType: string;
    }> = [
      {
        platform: Platform.LINKEDIN,
        title: 'Lessons from Scaling Redis + BullMQ Workers',
        content:
          '<p>Drafting our engineering retrospective on idempotent job IDs and graceful retries.</p>',
        mediaType: 'POST',
      },
      {
        platform: Platform.INSTAGRAM,
        title: null,
        content: '<p>Carousel draft: 5 dark-mode typography rules for developer tools.</p>',
        mediaType: 'CAROUSEL',
      },
      {
        platform: Platform.YOUTUBE,
        title: 'Building a Zero-Flicker Next.js 16 Analytics Dashboard',
        content: '<p>Draft script for our upcoming 8-minute architecture deep dive.</p>',
        mediaType: 'VIDEO_POST',
      },
      {
        platform: Platform.INSTAGRAM,
        title: null,
        content: '<p>Behind-the-scenes studio setup shot — ready for caption polish.</p>',
        mediaType: 'IMAGE',
      },
      {
        platform: Platform.YOUTUBE,
        title: '3 Redis Commands Every Backend Dev Should Know #shorts',
        content: '<p>Quick script draft for Shorts batching. #shorts</p>',
        mediaType: 'SHORT',
      },
    ];

    draftSpecs.forEach((spec, idx) => {
      const accountId = accountIdByPlatform.get(spec.platform);
      if (!accountId) return;

      postsToCreate.push({
        userId: user.id,
        accountId,
        platform: spec.platform,
        status: PostStatus.DRAFT,
        title: spec.title,
        content: spec.content,
        mediaUrls: [],
        driveFileIds: [],
        publishAt: null,
        threadGroupId: `${DEMO_THREAD_PREFIX}draft-${idx + 1}`,
        threadOrder: 0,
        externalPostId: null,
        externalUrl: null,
        failedReason: null,
        likesCount: null,
        commentsCount: null,
        sharesCount: null,
        savesCount: null,
        viewCount: null,
        mediaType: spec.mediaType,
        analyticsSyncedAt: null,
        createdAt: now,
      });
    });

    // 2E. FAILED posts across platforms (with actionable error reasons for retry/calendar visibility)
    const failedSpecs: Array<{
      platform: Platform;
      daysAgo: number;
      hourUtc: number;
      title: string | null;
      content: string;
      mediaType: string;
      failedReason: string;
    }> = [
      {
        platform: Platform.INSTAGRAM,
        daysAgo: 15,
        hourUtc: 14,
        title: null,
        content: '<p>Product launch teaser clip — testing ultra-wide export format.</p>',
        mediaType: 'REEL',
        failedReason:
          'Instagram media container processing failed: video aspect ratio must be between 4:5 and 16:9.',
      },
      {
        platform: Platform.LINKEDIN,
        daysAgo: 8,
        hourUtc: 6,
        title: 'Weekend Engineering Notes: Distributed Rate Limiters',
        content:
          '<p>Comparing token bucket vs sliding window algorithms across multi-region Redis clusters.</p>',
        mediaType: 'POST',
        failedReason:
          'LinkedIn API temporary 503 service unavailable during scheduled publish window. Ready to retry.',
      },
      {
        platform: Platform.YOUTUBE,
        daysAgo: 3,
        hourUtc: 12,
        title: 'Deep Dive: Prisma 7 Query Performance Benchmarks',
        content:
          '<p>Benchmarking raw SQL vs Prisma 7 driver adapters under 500 concurrent requests.</p>',
        mediaType: 'VIDEO_POST',
        failedReason:
          'YouTube upload interrupted: source Drive file stream timed out at 92%. Retry recommended.',
      },
    ];

    failedSpecs.forEach((spec, idx) => {
      const accountId = accountIdByPlatform.get(spec.platform);
      if (!accountId) return;

      const failDate = new Date(now.getTime() - spec.daysAgo * DAY_MS);
      failDate.setUTCHours(spec.hourUtc, 45, 0, 0);

      postsToCreate.push({
        userId: user.id,
        accountId,
        platform: spec.platform,
        status: PostStatus.FAILED,
        title: spec.title,
        content: spec.content,
        mediaUrls: [],
        driveFileIds: [],
        publishAt: failDate,
        threadGroupId: `${DEMO_THREAD_PREFIX}fail-${idx + 1}`,
        threadOrder: 0,
        externalPostId: null,
        externalUrl: null,
        failedReason: spec.failedReason,
        likesCount: null,
        commentsCount: null,
        sharesCount: null,
        savesCount: null,
        viewCount: null,
        mediaType: spec.mediaType,
        analyticsSyncedAt: null,
        createdAt: failDate,
      });
    });

    await prisma.socialPost.createMany({ data: postsToCreate });

    process.stdout.write(
      `Seeded ${DEMO_ACCOUNTS.length} lifetime SocialAccounts and ${postsToCreate.length} SocialPosts (2-month growth dataset) for user ${user.id} (${user.email}).\n`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void main().catch((err: unknown) => {
  process.stderr.write(`Demo seed failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
