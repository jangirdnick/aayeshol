import type {
  ActionableInsight,
  AITargetPlatform,
  DashboardPlatformReportResponse,
  PlatformAccountReport,
  PlatformDailyPoint,
  PlatformMediaBreakdownItem,
  PlatformMediaType,
  PlatformReportRange,
  RankedPostItem,
} from '@aayeshol/types';

const DEMO_USER_ID = process.env.DEMO_USER_ID?.trim() || 'cmxpt6eko000202p2j6v33slf';
const DAY_MS = 86_400_000;

export function isDemoReportUser(userId: string): boolean {
  return userId === DEMO_USER_ID;
}

interface DemoPostSeed {
  id: string;
  platform: 'instagram' | 'youtube' | 'linkedin';
  daysAgo: number;
  title: string | null;
  content: string;
  mediaType: PlatformMediaType;
  likesCount: number;
  commentsCount: number;
  sharesCount: number | null;
  savesCount: number | null;
  viewCount: number;
  externalUrl: string;
}

const DEMO_POSTS: readonly DemoPostSeed[] = [
  // Instagram (12 high-performing posts across 60 days)
  {
    id: 'demo-ig-1',
    platform: 'instagram',
    daysAgo: 2,
    title: null,
    content:
      'Thank you for 60 days of non-stop growth — next week we ship automated thread remixing.',
    mediaType: 'REEL',
    likesCount: 2150,
    commentsCount: 158,
    sharesCount: 268,
    savesCount: 672,
    viewCount: 47200,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-50/',
  },
  {
    id: 'demo-ig-2',
    platform: 'instagram',
    daysAgo: 4,
    title: null,
    content:
      '60 days of shipping in public: 44k+ reach on a single Carousel without spending $1 on ads.',
    mediaType: 'CAROUSEL_ALBUM',
    likesCount: 1920,
    commentsCount: 142,
    sharesCount: 246,
    savesCount: 615,
    viewCount: 44600,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-47/',
  },
  {
    id: 'demo-ig-3',
    platform: 'instagram',
    daysAgo: 9,
    title: null,
    content: 'Behind our 45k-view Reel: lighting, pacing, and the exact caption framework we used.',
    mediaType: 'REEL',
    likesCount: 1740,
    commentsCount: 129,
    sharesCount: 218,
    savesCount: 540,
    viewCount: 39600,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-44/',
  },
  {
    id: 'demo-ig-4',
    platform: 'instagram',
    daysAgo: 14,
    title: null,
    content:
      'Weekly analytics breakdown: why saves matter 3x more than likes for Instagram organic reach.',
    mediaType: 'CAROUSEL_ALBUM',
    likesCount: 1480,
    commentsCount: 112,
    sharesCount: 194,
    savesCount: 486,
    viewCount: 33900,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-41/',
  },
  {
    id: 'demo-ig-5',
    platform: 'instagram',
    daysAgo: 16,
    title: null,
    content:
      'Watch our AI Studio turn a single YouTube link into 3 platform-native posts in real time.',
    mediaType: 'REEL',
    likesCount: 1340,
    commentsCount: 96,
    sharesCount: 175,
    savesCount: 432,
    viewCount: 30800,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-38/',
  },
  {
    id: 'demo-ig-6',
    platform: 'instagram',
    daysAgo: 21,
    title: null,
    content: 'Save this: 5 high-converting carousel cover templates for technical founders.',
    mediaType: 'CAROUSEL_ALBUM',
    likesCount: 1120,
    commentsCount: 81,
    sharesCount: 142,
    savesCount: 378,
    viewCount: 25400,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-35/',
  },
  {
    id: 'demo-ig-7',
    platform: 'instagram',
    daysAgo: 25,
    title: null,
    content:
      'Zero-latency Google Drive to Instagram Reels streaming — no bloated server disks, just clean signed streams.',
    mediaType: 'REEL',
    likesCount: 960,
    commentsCount: 74,
    sharesCount: 126,
    savesCount: 334,
    viewCount: 22100,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-32/',
  },
  {
    id: 'demo-ig-8',
    platform: 'instagram',
    daysAgo: 28,
    title: null,
    content:
      'The exact content repurposing loop: 1 YouTube video -> 1 LinkedIn deep dive -> 2 Instagram Reels.',
    mediaType: 'CAROUSEL_ALBUM',
    likesCount: 820,
    commentsCount: 62,
    sharesCount: 104,
    savesCount: 288,
    viewCount: 17900,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-29/',
  },
  {
    id: 'demo-ig-9',
    platform: 'instagram',
    daysAgo: 35,
    title: null,
    content: 'Carousel: 6 typography mistakes that make developer SaaS apps look amateur.',
    mediaType: 'CAROUSEL_ALBUM',
    likesCount: 640,
    commentsCount: 48,
    sharesCount: 78,
    savesCount: 212,
    viewCount: 13600,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-23/',
  },
  {
    id: 'demo-ig-10',
    platform: 'instagram',
    daysAgo: 42,
    title: null,
    content:
      'Day-in-the-life shipping AI Studio v2: from raw Drive clip to 3 scheduled platform posts in 45 seconds.',
    mediaType: 'REEL',
    likesCount: 498,
    commentsCount: 39,
    sharesCount: 59,
    savesCount: 156,
    viewCount: 9840,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-17/',
  },
  {
    id: 'demo-ig-11',
    platform: 'instagram',
    daysAgo: 49,
    title: null,
    content: 'Swipe through our 5-rule checklist before shipping any new dashboard card.',
    mediaType: 'CAROUSEL_ALBUM',
    likesCount: 345,
    commentsCount: 28,
    sharesCount: 41,
    savesCount: 109,
    viewCount: 6750,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-11/',
  },
  {
    id: 'demo-ig-12',
    platform: 'instagram',
    daysAgo: 56,
    title: null,
    content:
      'OLED #000000 vs muddy dark gray — why contrast discipline makes analytics charts pop.',
    mediaType: 'IMAGE',
    likesCount: 228,
    commentsCount: 21,
    sharesCount: 26,
    savesCount: 74,
    viewCount: 4120,
    externalUrl: 'https://www.instagram.com/p/demo-instagram-5/',
  },

  // YouTube (11 high-performing Shorts & Videos across 60 days)
  {
    id: 'demo-yt-1',
    platform: 'youtube',
    daysAgo: 2,
    title: 'The Complete 2027 AI Content Engine Workflow #shorts',
    content:
      'From Google Drive asset to YouTube Short, Instagram Reel, and LinkedIn post in one click. #shorts',
    mediaType: 'SHORT',
    likesCount: 2480,
    commentsCount: 174,
    sharesCount: null,
    savesCount: null,
    viewCount: 68400,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-49',
  },
  {
    id: 'demo-yt-2',
    platform: 'youtube',
    daysAgo: 9,
    title: '3-Second Hook Formula That Tripled Our Retention #shorts',
    content:
      'Lead with the concrete outcome, show the visual proof in frame 1, and cut the intro fluff. #shorts',
    mediaType: 'SHORT',
    likesCount: 1980,
    commentsCount: 138,
    sharesCount: null,
    savesCount: null,
    viewCount: 48200,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-45',
  },
  {
    id: 'demo-yt-3',
    platform: 'youtube',
    daysAgo: 11,
    title: 'Shipping Instagram Carousels & Reels via Meta Graph API v22',
    content:
      'Handling container polling, aspect-ratio validation, and permalink lookup cleanly in NestJS.',
    mediaType: 'VIDEO_POST',
    likesCount: 1620,
    commentsCount: 124,
    sharesCount: null,
    savesCount: null,
    viewCount: 39400,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-42',
  },
  {
    id: 'demo-yt-4',
    platform: 'youtube',
    daysAgo: 16,
    title: '3-Line Zod Pattern for Bulletproof API Contracts #shorts',
    content:
      'Validate every response envelope at the boundary so UI crashes become impossible. #shorts',
    mediaType: 'SHORT',
    likesCount: 1460,
    commentsCount: 108,
    sharesCount: null,
    savesCount: null,
    viewCount: 34900,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-39',
  },
  {
    id: 'demo-yt-5',
    platform: 'youtube',
    daysAgo: 18,
    title: 'How We Built a Production AI Social Media SaaS from Scratch',
    content:
      'Full walkthrough of Aayeshol v2: 2-step OTP auth, AES-256-GCM OAuth vault, multi-provider AI studio, and live analytics.',
    mediaType: 'VIDEO_POST',
    likesCount: 1290,
    commentsCount: 98,
    sharesCount: null,
    savesCount: null,
    viewCount: 31200,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-36',
  },
  {
    id: 'demo-yt-6',
    platform: 'youtube',
    daysAgo: 23,
    title: 'How We Cut LLM API Costs by 70% With Key-Pool Rotation #shorts',
    content:
      'Smart fallback cascades across Gemini and OpenRouter without dropping a single user request. #shorts',
    mediaType: 'SHORT',
    likesCount: 1080,
    commentsCount: 84,
    sharesCount: null,
    savesCount: null,
    viewCount: 25600,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-33',
  },
  {
    id: 'demo-yt-7',
    platform: 'youtube',
    daysAgo: 28,
    title: 'Real-Time Analytics Sync Across YouTube, Meta & LinkedIn',
    content:
      'How we aggregate views, watch time, saves, and impressions into one unified dashboard.',
    mediaType: 'VIDEO_POST',
    likesCount: 910,
    commentsCount: 72,
    sharesCount: null,
    savesCount: null,
    viewCount: 21400,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-30',
  },
  {
    id: 'demo-yt-8',
    platform: 'youtube',
    daysAgo: 35,
    title: 'AES-256-GCM OAuth Token Vault in NestJS #shorts',
    content:
      'Never store social access tokens in plaintext. Here is our 25-line crypto utility. #shorts',
    mediaType: 'SHORT',
    likesCount: 710,
    commentsCount: 56,
    sharesCount: null,
    savesCount: null,
    viewCount: 15400,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-24',
  },
  {
    id: 'demo-yt-9',
    platform: 'youtube',
    daysAgo: 42,
    title: 'How We Built Idempotent Retry Logic for Failed Social Posts',
    content: 'Preventing duplicate DB rows and race conditions during concurrent publish retries.',
    mediaType: 'VIDEO_POST',
    likesCount: 540,
    commentsCount: 44,
    sharesCount: null,
    savesCount: null,
    viewCount: 10800,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-18',
  },
  {
    id: 'demo-yt-10',
    platform: 'youtube',
    daysAgo: 49,
    title: 'Why OAuth Refresh Tokens Fail Silently in Production #shorts',
    content:
      'Always set access_type=offline and prompt=consent or users lose refresh tokens on reconnect. #shorts',
    mediaType: 'SHORT',
    likesCount: 430,
    commentsCount: 33,
    sharesCount: null,
    savesCount: null,
    viewCount: 8420,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-12',
  },
  {
    id: 'demo-yt-11',
    platform: 'youtube',
    daysAgo: 58,
    title: '60-Second Postgres Indexing Trick That Cut Queries by 80%',
    content: 'Composite indexes in PostgreSQL + Prisma 7 explained in under 60 seconds. #shorts',
    mediaType: 'SHORT',
    likesCount: 285,
    commentsCount: 19,
    sharesCount: null,
    savesCount: null,
    viewCount: 4920,
    externalUrl: 'https://www.youtube.com/watch?v=demo-youtube-3',
  },

  // LinkedIn (10 posts across 60 days)
  {
    id: 'demo-li-1',
    platform: 'linkedin',
    daysAgo: 4,
    title: '60 Days of Automated Multi-Platform Growth: Full Numbers & Playbook',
    content:
      'Two months, 3 days a week, zero missed slots. Here is the exact posting cadence and repurposing workflow that drove 25k+ LinkedIn impressions.',
    mediaType: 'POST',
    likesCount: 880,
    commentsCount: 114,
    sharesCount: 108,
    savesCount: null,
    viewCount: 24800,
    externalUrl: 'https://www.linkedin.com/feed/update/urn:li:share:demo-linkedin-48',
  },
  {
    id: 'demo-li-2',
    platform: 'linkedin',
    daysAgo: 7,
    title: 'Why Top Creators Treat Their Content Calendar Like a CI/CD Pipeline',
    content:
      'Draft -> AI Review -> Scheduled Queue -> Live Telemetry. Predictable systems beat bursts of inspiration every single time.',
    mediaType: 'POST',
    likesCount: 790,
    commentsCount: 96,
    sharesCount: 94,
    savesCount: null,
    viewCount: 22900,
    externalUrl: 'https://www.linkedin.com/feed/update/urn:li:share:demo-linkedin-46',
  },
  {
    id: 'demo-li-3',
    platform: 'linkedin',
    daysAgo: 14,
    title: 'Your Best Posts Are Your Best Prompts',
    content:
      'Instead of starting from a blank prompt, feed your top 1% posts back into your AI workflow as Tone DNA. Consistency becomes effortless.',
    mediaType: 'POST',
    likesCount: 640,
    commentsCount: 82,
    sharesCount: 79,
    savesCount: null,
    viewCount: 18600,
    externalUrl: 'https://www.linkedin.com/feed/update/urn:li:share:demo-linkedin-40',
  },
  {
    id: 'demo-li-4',
    platform: 'linkedin',
    daysAgo: 23,
    title: 'Why Creators Abandon Scheduling Tools (And How We Fixed It)',
    content:
      'Creators hate switching between 5 tabs for captions, Drive assets, and previews. Bringing live platform card previews into one studio changed retention.',
    mediaType: 'POST',
    likesCount: 510,
    commentsCount: 64,
    sharesCount: 61,
    savesCount: null,
    viewCount: 14900,
    externalUrl: 'https://www.linkedin.com/feed/update/urn:li:share:demo-linkedin-34',
  },
  {
    id: 'demo-li-5',
    platform: 'linkedin',
    daysAgo: 32,
    title: '5 Engineering Decisions That Kept Our AI Pipeline Under 6 Seconds',
    content:
      '1. Parallel platform agents via Promise.allSettled. 2. Deterministic TS scheduler. 3. Key-pool rotation on 429s. 4. Bounded media streaming.',
    mediaType: 'POST',
    likesCount: 370,
    commentsCount: 49,
    sharesCount: 46,
    savesCount: null,
    viewCount: 10900,
    externalUrl: 'https://www.linkedin.com/feed/update/urn:li:share:demo-linkedin-25',
  },
  {
    id: 'demo-li-6',
    platform: 'linkedin',
    daysAgo: 39,
    title: 'What 30 Days of Consistent Multi-Platform Publishing Taught Us',
    content:
      'Distribution compounds faster than features. Publishing 3x/week across LinkedIn, Instagram, and YouTube tripled inbound demo requests.',
    mediaType: 'POST',
    likesCount: 265,
    commentsCount: 38,
    sharesCount: 31,
    savesCount: null,
    viewCount: 7340,
    externalUrl: 'https://www.linkedin.com/feed/update/urn:li:share:demo-linkedin-19',
  },
  {
    id: 'demo-li-7',
    platform: 'linkedin',
    daysAgo: 46,
    title: 'Stop Writing Generic AI Prompts — Use Voice Fingerprints',
    content:
      'Audience fatigue happens when every post sounds like default LLM copy. Feeding 3 real writing samples into Tone DNA changes everything.',
    mediaType: 'POST',
    likesCount: 192,
    commentsCount: 27,
    sharesCount: 23,
    savesCount: null,
    viewCount: 5180,
    externalUrl: 'https://www.linkedin.com/feed/update/urn:li:share:demo-linkedin-13',
  },
  {
    id: 'demo-li-8',
    platform: 'linkedin',
    daysAgo: 53,
    title: 'Queue-Driven Publishing vs Cron Jobs at Scale',
    content:
      'Cron jobs silently drop retries when workers restart. Moving scheduled publishing to BullMQ + Redis gave us idempotent retries and zero missed slots.',
    mediaType: 'POST',
    likesCount: 138,
    commentsCount: 19,
    sharesCount: 15,
    savesCount: null,
    viewCount: 3640,
    externalUrl: 'https://www.linkedin.com/feed/update/urn:li:share:demo-linkedin-7',
  },
  {
    id: 'demo-li-9',
    platform: 'linkedin',
    daysAgo: 60,
    title: 'Why Most SaaS Onboarding Drops 60% of Users on Day 1',
    content:
      'Most SaaS onboarding fails before the first aha-moment. We cut setup from 7 steps to 2 and saw activation jump 34% in two weeks.',
    mediaType: 'POST',
    likesCount: 86,
    commentsCount: 12,
    sharesCount: 8,
    savesCount: null,
    viewCount: 2240,
    externalUrl: 'https://www.linkedin.com/feed/update/urn:li:share:demo-linkedin-1',
  },
];

const MEDIA_LABEL: Record<PlatformMediaType, string> = {
  REEL: 'Reels',
  CAROUSEL_ALBUM: 'Carousels',
  IMAGE: 'Images',
  VIDEO: 'Videos',
  STORY: 'Stories',
  SHORT: 'Shorts',
  VIDEO_POST: 'Videos',
  POST: 'Posts',
};

function computeScore(post: DemoPostSeed): number {
  const raw =
    post.likesCount +
    post.commentsCount * 2 +
    (post.sharesCount ?? 0) * 3 +
    (post.savesCount ?? 0) * 2 +
    post.viewCount * 0.1;
  return Math.round(raw * 10) / 10;
}

function toRankedPost(post: DemoPostSeed, rank: number, now: Date): RankedPostItem {
  const publishDate = new Date(now.getTime() - post.daysAgo * DAY_MS);
  const previewSource = post.title ?? post.content;
  const contentPreview =
    previewSource.length > 110 ? `${previewSource.slice(0, 107).trimEnd()}...` : previewSource;

  return {
    rank,
    id: post.id,
    dbPostId: null,
    platform: post.platform,
    title: post.title,
    contentPreview,
    content: post.content,
    externalUrl: post.externalUrl,
    publishAt: publishDate.toISOString(),
    mediaType: post.mediaType,
    thumbnailUrl: null,
    likesCount: post.likesCount,
    commentsCount: post.commentsCount,
    sharesCount: post.sharesCount,
    savesCount: post.savesCount,
    viewCount: post.viewCount,
    engagementScore: computeScore(post),
    analyticsSyncedAt: now.toISOString(),
  };
}

function buildBreakdown(posts: readonly DemoPostSeed[]): PlatformMediaBreakdownItem[] {
  const byType = new Map<PlatformMediaType, PlatformMediaBreakdownItem>();
  for (const post of posts) {
    const existing = byType.get(post.mediaType) ?? {
      mediaType: post.mediaType,
      label: MEDIA_LABEL[post.mediaType],
      count: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      views: 0,
    };
    existing.count += 1;
    existing.likes += post.likesCount;
    existing.comments += post.commentsCount;
    existing.shares += post.sharesCount ?? 0;
    existing.saves += post.savesCount ?? 0;
    existing.views += post.viewCount;
    byType.set(post.mediaType, existing);
  }
  return Array.from(byType.values()).sort((a, b) => b.views - a.views);
}

function buildDailySeries(
  posts: readonly DemoPostSeed[],
  startDate: string,
  endDate: string,
  baseAudience: number,
  dailyGrowthFactor: number,
  now: Date,
): PlatformDailyPoint[] {
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  const totalDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
  const bucketSize = totalDays > 90 ? 7 : 1;

  const postByDay = new Map<string, { posts: number; engagement: number; views: number }>();
  for (const post of posts) {
    const d = new Date(now.getTime() - post.daysAgo * DAY_MS).toISOString().slice(0, 10);
    const prev = postByDay.get(d) ?? { posts: 0, engagement: 0, views: 0 };
    prev.posts += 1;
    prev.engagement +=
      post.likesCount + post.commentsCount + (post.sharesCount ?? 0) + (post.savesCount ?? 0);
    prev.views += post.viewCount;
    postByDay.set(d, prev);
  }

  const series: PlatformDailyPoint[] = [];
  const windowLimitDays = Math.min(totalDays, 90);
  const loopStartMs = totalDays > 90 ? Math.max(startMs, endMs - 89 * DAY_MS) : startMs;

  let runningAudience = Math.max(
    1000,
    baseAudience - Math.round(windowLimitDays * dailyGrowthFactor),
  );
  for (let ms = loopStartMs; ms <= endMs; ms += bucketSize * DAY_MS) {
    let bucketPosts = 0;
    let bucketEngagement = 0;
    let bucketViews = 0;
    for (let offset = 0; offset < bucketSize; offset += 1) {
      const dayMs = ms + offset * DAY_MS;
      if (dayMs > endMs) break;
      const dayIso = new Date(dayMs).toISOString().slice(0, 10);
      const entry = postByDay.get(dayIso);
      if (entry) {
        bucketPosts += entry.posts;
        bucketEngagement += entry.engagement;
        bucketViews += entry.views;
      }
    }

    const gained = Math.max(12, Math.round(dailyGrowthFactor * bucketSize + bucketViews * 0.0025));
    const lost = Math.max(2, Math.round(gained * 0.08));
    runningAudience = Math.min(baseAudience, runningAudience + (gained - lost));

    series.push({
      date: new Date(ms).toISOString().slice(0, 10),
      posts: bucketPosts,
      engagement: bucketEngagement,
      views: bucketViews,
      audienceCount: runningAudience,
      audienceGained: gained,
      audienceLost: lost,
    });
  }

  return series;
}

export function buildDemoPlatformReport(params: {
  range: PlatformReportRange;
  startDate: string;
  endDate: string;
  timezone: string;
  platformFilter?: AITargetPlatform;
}): DashboardPlatformReportResponse {
  const now = new Date();
  const startMs = Date.parse(`${params.startDate}T00:00:00Z`);
  const endMs = Date.parse(`${params.endDate}T23:59:59Z`);

  const inWindow = (post: DemoPostSeed): boolean => {
    const postMs = now.getTime() - post.daysAgo * DAY_MS;
    return postMs >= startMs && postMs <= endMs;
  };

  const windowPosts = DEMO_POSTS.filter(inWindow);

  // Instagram report
  const igPosts = windowPosts.filter((p) => p.platform === 'instagram');
  const igLikes = igPosts.reduce((s, p) => s + p.likesCount, 0);
  const igComments = igPosts.reduce((s, p) => s + p.commentsCount, 0);
  const igShares = igPosts.reduce((s, p) => s + (p.sharesCount ?? 0), 0);
  const igSaves = igPosts.reduce((s, p) => s + (p.savesCount ?? 0), 0);
  const igViews = igPosts.reduce((s, p) => s + p.viewCount, 0);
  const igEngagement = igLikes + igComments + igShares + igSaves;
  const igReach = Math.round(igViews * 0.78);
  const igFollowers = 48920;
  const igFollowerDelta = Math.max(240, Math.round(igViews * 0.022));

  const instagramReport: PlatformAccountReport = {
    platform: 'instagram',
    connected: true,
    comingSoon: false,
    accountName: '@aayeshol.studio',
    accountAvatar: null,
    postsPublished: igPosts.length,
    totalEngagement: igEngagement,
    avgEngagementPerPost: igPosts.length > 0 ? Math.round(igEngagement / igPosts.length) : 0,
    accountReach: igReach,
    followersCount: igFollowers,
    audienceKind: 'FOLLOWERS',
    audienceLabel: 'Followers',
    followerDelta: igFollowerDelta,
    insights: {
      views: igViews,
      profileVisits: Math.round(igReach * 0.095),
      followersReachedPct: 38,
      nonFollowersReachedPct: 62,
      watchTimeMinutes: null,
      avgViewDurationSec: null,
      avgContentDurationSec: null,
      subscribersGained: null,
      subscribersLost: null,
      searchAppearances: null,
      engagementRatePct: igReach > 0 ? Math.round((igEngagement / igReach) * 1000) / 10 : 6.4,
      scopeNotice: null,
      savesTotal: igSaves,
      sharesTotal: igShares,
      commentsTotal: igComments,
      reactionsTotal: igLikes,
      channelViewsTotal: null,
      channelVideoCount: null,
      mediaCountTotal: 142,
      storyCount: 4,
      storyReach: 14200,
      storyViews: 19650,
      mediaBreakdown: buildBreakdown(igPosts),
      dailySeries: buildDailySeries(
        igPosts,
        params.startDate,
        params.endDate,
        igFollowers,
        95,
        now,
      ),
      audienceDeltaSource: 'platform',
    },
    topPosts: [...igPosts]
      .sort((a, b) => computeScore(b) - computeScore(a))
      .slice(0, 10)
      .map((p, idx) => toRankedPost(p, idx + 1, now)),
  };

  // YouTube report
  const ytPosts = windowPosts.filter((p) => p.platform === 'youtube');
  const ytLikes = ytPosts.reduce((s, p) => s + p.likesCount, 0);
  const ytComments = ytPosts.reduce((s, p) => s + p.commentsCount, 0);
  const ytViews = ytPosts.reduce((s, p) => s + p.viewCount, 0);
  const ytEngagement = ytLikes + ytComments;
  const ytFollowers = 34650;
  const ytSubsGained = Math.max(180, Math.round(ytViews * 0.018));
  const ytSubsLost = Math.max(14, Math.round(ytSubsGained * 0.07));

  const youtubeReport: PlatformAccountReport = {
    platform: 'youtube',
    connected: true,
    comingSoon: false,
    accountName: 'Aayeshol Labs',
    accountAvatar: null,
    postsPublished: ytPosts.length,
    totalEngagement: ytEngagement,
    avgEngagementPerPost: ytPosts.length > 0 ? Math.round(ytEngagement / ytPosts.length) : 0,
    accountReach: ytViews,
    followersCount: ytFollowers,
    audienceKind: 'SUBSCRIBERS',
    audienceLabel: 'Subscribers',
    followerDelta: ytSubsGained - ytSubsLost,
    insights: {
      views: ytViews,
      profileVisits: null,
      followersReachedPct: null,
      nonFollowersReachedPct: null,
      watchTimeMinutes: Math.round(ytViews * 2.45),
      avgViewDurationSec: 184,
      avgContentDurationSec: 235,
      subscribersGained: ytSubsGained,
      subscribersLost: ytSubsLost,
      searchAppearances: null,
      engagementRatePct: ytViews > 0 ? Math.round((ytEngagement / ytViews) * 1000) / 10 : 4.8,
      scopeNotice: null,
      savesTotal: null,
      sharesTotal: null,
      commentsTotal: ytComments,
      reactionsTotal: ytLikes,
      channelViewsTotal: 1248900,
      channelVideoCount: 86,
      mediaCountTotal: null,
      storyCount: null,
      storyReach: null,
      storyViews: null,
      mediaBreakdown: buildBreakdown(ytPosts),
      dailySeries: buildDailySeries(
        ytPosts,
        params.startDate,
        params.endDate,
        ytFollowers,
        82,
        now,
      ),
      audienceDeltaSource: 'platform',
    },
    topPosts: [...ytPosts]
      .sort((a, b) => computeScore(b) - computeScore(a))
      .slice(0, 10)
      .map((p, idx) => toRankedPost(p, idx + 1, now)),
  };

  // LinkedIn report (populated for backend completeness; UI marks LinkedIn card under development)
  const liPosts = windowPosts.filter((p) => p.platform === 'linkedin');
  const liLikes = liPosts.reduce((s, p) => s + p.likesCount, 0);
  const liComments = liPosts.reduce((s, p) => s + p.commentsCount, 0);
  const liShares = liPosts.reduce((s, p) => s + (p.sharesCount ?? 0), 0);
  const liViews = liPosts.reduce((s, p) => s + p.viewCount, 0);
  const liEngagement = liLikes + liComments + liShares;
  const liFollowers = 19480;
  const liDelta = Math.max(95, Math.round(liViews * 0.015));

  const linkedinReport: PlatformAccountReport = {
    platform: 'linkedin',
    connected: true,
    comingSoon: false,
    accountName: 'Aayeshol Studio',
    accountAvatar: null,
    postsPublished: liPosts.length,
    totalEngagement: liEngagement,
    avgEngagementPerPost: liPosts.length > 0 ? Math.round(liEngagement / liPosts.length) : 0,
    accountReach: liViews,
    followersCount: liFollowers,
    audienceKind: 'CONNECTIONS',
    audienceLabel: 'Connections',
    followerDelta: liDelta,
    insights: {
      views: liViews,
      profileVisits: Math.round(liViews * 0.042),
      followersReachedPct: null,
      nonFollowersReachedPct: null,
      watchTimeMinutes: null,
      avgViewDurationSec: null,
      avgContentDurationSec: null,
      subscribersGained: null,
      subscribersLost: null,
      searchAppearances: Math.round(liViews * 0.14),
      engagementRatePct: liViews > 0 ? Math.round((liEngagement / liViews) * 1000) / 10 : 4.2,
      scopeNotice: null,
      savesTotal: null,
      sharesTotal: liShares,
      commentsTotal: liComments,
      reactionsTotal: liLikes,
      channelViewsTotal: null,
      channelVideoCount: null,
      mediaCountTotal: null,
      storyCount: null,
      storyReach: null,
      storyViews: null,
      mediaBreakdown: buildBreakdown(liPosts),
      dailySeries: buildDailySeries(
        liPosts,
        params.startDate,
        params.endDate,
        liFollowers,
        38,
        now,
      ),
      audienceDeltaSource: 'platform',
    },
    topPosts: [...liPosts]
      .sort((a, b) => computeScore(b) - computeScore(a))
      .slice(0, 10)
      .map((p, idx) => toRankedPost(p, idx + 1, now)),
  };

  // X (Twitter) — Coming Soon
  const twitterReport: PlatformAccountReport = {
    platform: 'twitter',
    connected: false,
    comingSoon: true,
    accountName: null,
    accountAvatar: null,
    postsPublished: 0,
    totalEngagement: 0,
    avgEngagementPerPost: null,
    accountReach: null,
    followersCount: null,
    audienceKind: 'FOLLOWERS',
    audienceLabel: 'Followers',
    followerDelta: null,
    insights: {
      views: null,
      profileVisits: null,
      followersReachedPct: null,
      nonFollowersReachedPct: null,
      watchTimeMinutes: null,
      avgViewDurationSec: null,
      avgContentDurationSec: null,
      subscribersGained: null,
      subscribersLost: null,
      searchAppearances: null,
      engagementRatePct: null,
      scopeNotice: null,
      savesTotal: null,
      sharesTotal: null,
      commentsTotal: null,
      reactionsTotal: null,
      channelViewsTotal: null,
      channelVideoCount: null,
      mediaCountTotal: null,
      storyCount: null,
      storyReach: null,
      storyViews: null,
      mediaBreakdown: [],
      dailySeries: [],
      audienceDeltaSource: 'unavailable',
    },
    topPosts: [],
  };

  const allPlatforms: PlatformAccountReport[] = [
    instagramReport,
    youtubeReport,
    linkedinReport,
    twitterReport,
  ];
  const platforms = params.platformFilter
    ? allPlatforms.filter((p) => p.platform === params.platformFilter)
    : allPlatforms;

  const filteredPosts = params.platformFilter
    ? windowPosts.filter((p) => p.platform === params.platformFilter)
    : windowPosts;

  const topPosts: RankedPostItem[] = [...filteredPosts]
    .sort((a, b) => computeScore(b) - computeScore(a))
    .slice(0, 10)
    .map((p, idx) => toRankedPost(p, idx + 1, now));

  const totalReach = platforms.reduce((sum, p) => sum + (p.accountReach ?? 0), 0);
  const netFollowers = platforms.reduce((sum, p) => sum + (p.followerDelta ?? 0), 0);
  const totalPosts = platforms.reduce((sum, p) => sum + p.postsPublished, 0);
  const totalEng = platforms.reduce((sum, p) => sum + p.totalEngagement, 0);

  const topWinner = topPosts[0];
  const insights: ActionableInsight[] = [
    ...(topWinner
      ? [
          {
            id: 'demo-winner',
            type: 'winner' as const,
            platform: topWinner.platform,
            title: 'Top breakout post this period',
            detail: `${topWinner.title ?? topWinner.contentPreview} is leading with ${topWinner.viewCount?.toLocaleString() ?? '0'} views and a ${topWinner.engagementScore} engagement score.`,
            metricLabel: `${topWinner.engagementScore} score`,
            ctaLabel: 'Remix in AI Studio',
            ctaHref: '/dashboard/ai-studio',
          },
        ]
      : []),
    {
      id: 'demo-ig-reach',
      type: 'opportunity',
      platform: 'instagram',
      title: '62% non-follower discovery on Instagram',
      detail:
        'Reels and Carousels are driving strong non-follower reach and saves. Keep pairing 30-second Reels with saveable Carousels.',
      metricLabel: `${igSaves.toLocaleString()} saves`,
      ctaLabel: 'Create Reel',
      ctaHref: '/dashboard/ai-studio',
    },
    {
      id: 'demo-yt-subs',
      type: 'cadence',
      platform: 'youtube',
      title: 'YouTube Shorts fueling subscriber velocity',
      detail: `Added +${ytSubsGained.toLocaleString()} subscribers with a 4.8%+ interaction rate across Shorts and deep-dive tutorials.`,
      metricLabel: `+${(ytSubsGained - ytSubsLost).toLocaleString()} net subs`,
      ctaLabel: 'Schedule Short',
      ctaHref: '/dashboard/ai-studio',
    },
  ];

  return {
    range: params.range,
    startDate: params.startDate,
    endDate: params.endDate,
    timezone: params.timezone,
    generatedAt: now.toISOString(),
    kpis: {
      totalReach,
      netFollowers,
      totalPosts,
      avgEngagement: totalPosts > 0 ? Math.round(totalEng / totalPosts) : 0,
    },
    insights,
    topPosts,
    platforms,
  };
}
