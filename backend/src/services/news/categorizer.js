/**
 * Rule-based multi-label category classifier covering all 28 Tech categories
 * plus 8 General News categories (India, World, Business, Politics, Sports,
 * Entertainment, Health & Lifestyle, Education & Careers).
 */

export const CATEGORY_RULES = [
  // ---- Tech Categories (28) ----
  {
    slug: 'artificial-intelligence',
    name: 'Artificial Intelligence',
    scope: 'tech',
    keywords: [
      'artificial intelligence', 'generative ai', 'ai model', 'ai system', 'deepmind',
      'openai', 'anthropic', 'gemini', 'claude', 'gpt-4', 'gpt-5', 'copilot', 'ai safety',
      'neural network', 'multimodal', 'foundation model', 'reasoning model',
    ],
  },
  {
    slug: 'machine-learning',
    name: 'Machine Learning',
    scope: 'tech',
    keywords: [
      'machine learning', 'deep learning', 'pytorch', 'tensorflow', 'hugging face',
      'fine-tuning', 'fine tuning', 'reinforcement learning', 'diffusion model', 'transformer',
      'training run', 'benchmark', 'weights', 'inference', 'quantization', 'mlops',
    ],
  },
  {
    slug: 'large-language-models',
    name: 'Large Language Models',
    scope: 'tech',
    keywords: [
      'llm', 'large language model', 'language model', 'chatgpt', 'claude', 'llama',
      'mistral', 'deepseek', 'qwen', 'gemini', 'context window', 'token', 'prompt engineering',
      'rag', 'retrieval-augmented', 'gpt-',
    ],
  },
  {
    slug: 'ai-agents',
    name: 'AI Agents',
    scope: 'tech',
    keywords: [
      'ai agent', 'agentic', 'autonomous agent', 'multi-agent', 'mcp', 'model context protocol',
      'tool use', 'coding agent', 'computer use', 'workflow agent',
    ],
  },
  {
    slug: 'web-development',
    name: 'Web Development',
    scope: 'tech',
    keywords: [
      'web development', 'frontend', 'html', 'css', 'tailwind', 'vite', 'webpack',
      'next.js', 'nextjs', 'remix', 'astro', 'svelte', 'browser', 'webassembly', 'wasm',
      'webgpu', 'pwa', 'service worker', 'http/3', 'dom',
    ],
  },
  {
    slug: 'programming',
    name: 'Programming',
    scope: 'tech',
    keywords: [
      'programming', 'software engineering', 'compiler', 'rust', 'golang', 'go ', 'c++',
      'typescript', 'algorithm', 'data structure', 'codebase', 'refactor', 'debugging',
      'programming language', 'sdk', 'api', 'developer',
    ],
  },
  {
    slug: 'javascript',
    name: 'JavaScript',
    scope: 'tech',
    keywords: [
      'javascript', 'ecmascript', 'typescript', 'v8 engine', 'bun', 'deno', 'npm', 'pnpm', 'es202',
    ],
  },
  {
    slug: 'react',
    name: 'React',
    scope: 'tech',
    keywords: [
      'react', 'react 19', 'react native', 'jsx', 'next.js', 'tanstack', 'redux', 'server components',
    ],
  },
  {
    slug: 'nodejs',
    name: 'Node.js',
    scope: 'tech',
    keywords: [
      'node.js', 'nodejs', 'express.js', 'fastify', 'nestjs', 'libuv', 'npm package',
    ],
  },
  {
    slug: 'python',
    name: 'Python',
    scope: 'tech',
    keywords: [
      'python', 'django', 'fastapi', 'flask', 'pypi', 'cpython', 'ruff', 'uv ', 'pandas', 'numpy',
    ],
  },
  {
    slug: 'startups',
    name: 'Startups',
    scope: 'tech',
    keywords: [
      'startup', 'series a', 'series b', 'series c', 'seed round', 'venture capital',
      'y combinator', 'founder', 'valuation', 'raises $', 'funding round', 'acquisition', 'ipo',
    ],
  },
  {
    slug: 'big-tech',
    name: 'Big Tech',
    scope: 'tech',
    keywords: [
      'apple', 'google', 'microsoft', 'meta', 'amazon', 'alphabet', 'tesla', 'antitrust',
      'earnings', 'big tech', 'silicon valley', 'tim cook', 'satya nadella', 'sundar pichai',
    ],
  },
  {
    slug: 'cybersecurity',
    name: 'Cybersecurity',
    scope: 'tech',
    keywords: [
      'cybersecurity', 'vulnerability', 'cve-', 'zero-day', 'zero day', 'ransomware',
      'malware', 'data breach', 'phishing', 'exploit', 'encryption', 'ddos', 'infosec',
      'security flaw', 'patch', 'botnet', 'passkey', 'backdoor',
    ],
  },
  {
    slug: 'cloud-computing',
    name: 'Cloud Computing',
    scope: 'tech',
    keywords: [
      'aws', 'amazon web services', 'azure', 'google cloud', 'gcp', 'cloudflare',
      'serverless', 'cloud computing', 's3', 'lambda', 'edge compute', 'multi-cloud', 'data center',
    ],
  },
  {
    slug: 'devops',
    name: 'DevOps',
    scope: 'tech',
    keywords: [
      'devops', 'kubernetes', 'k8s', 'docker', 'container', 'terraform', 'ci/cd',
      'github actions', 'observability', 'prometheus', 'grafana', 'sre', 'infrastructure as code',
      'helm', 'deployment',
    ],
  },
  {
    slug: 'open-source',
    name: 'Open Source',
    scope: 'tech',
    keywords: [
      'open source', 'open-source', 'foss', 'linux', 'kernel', 'mit license', 'apache license',
      'gpl', 'gnu', 'mozilla', 'firefox', 'ubuntu', 'debian', 'fedora', 'maintainer',
    ],
  },
  {
    slug: 'github-projects',
    name: 'GitHub Projects',
    scope: 'tech',
    keywords: [
      'github', 'repository', 'pull request', 'open-sourced on github', 'github copilot',
      'git ', 'release v', 'changelog',
    ],
  },
  {
    slug: 'hardware',
    name: 'Hardware',
    scope: 'tech',
    keywords: [
      'hardware', 'gpu', 'cpu', 'laptop', 'desktop', 'motherboard', 'ram', 'ssd',
      'pcie', 'workstation', 'server rack', 'macbook', 'thinkpad', 'arm64', 'risc-v',
    ],
  },
  {
    slug: 'semiconductors',
    name: 'Semiconductors',
    scope: 'tech',
    keywords: [
      'semiconductor', 'chip', 'tsmc', 'nvidia', 'amd', 'intel', 'qualcomm', 'broadcom',
      'asml', 'lithography', '2nm', '3nm', 'wafer', 'silicon', 'blackwell', 'h100', 'b200', 'npu',
    ],
  },
  {
    slug: 'robotics',
    name: 'Robotics',
    scope: 'tech',
    keywords: [
      'robot', 'robotics', 'humanoid', 'boston dynamics', 'figure ai', 'drone', 'autonomous vehicle',
      'waymo', 'lidar', 'actuator', 'embodied ai',
    ],
  },
  {
    slug: 'space-technology',
    name: 'Space Technology',
    scope: 'tech',
    keywords: [
      'space', 'nasa', 'spacex', 'starship', 'falcon 9', 'rocket', 'satellite', 'orbit',
      'starlink', 'mars', 'lunar', 'moon', 'esa', 'isro', 'telescope', 'jwst', 'astronaut',
    ],
  },
  {
    slug: 'science',
    name: 'Science',
    scope: 'tech',
    keywords: [
      'science', 'physics', 'quantum computing', 'qubit', 'fusion', 'biotech', 'crispr',
      'climate', 'battery', 'solid-state', 'neuroscience', 'breakthrough', 'discovery', 'study finds',
    ],
  },
  {
    slug: 'gaming',
    name: 'Gaming',
    scope: 'tech',
    keywords: [
      'gaming', 'video game', 'steam', 'playstation', 'xbox', 'nintendo', 'switch',
      'unreal engine', 'unity', 'esports', 'rtx', 'dlss', 'frame rate', 'valve', 'steam deck',
    ],
  },
  {
    slug: 'gadgets',
    name: 'Gadgets',
    scope: 'tech',
    keywords: [
      'gadget', 'wearable', 'smartwatch', 'earbuds', 'headset', 'vr', 'ar glasses',
      'vision pro', 'camera', 'smart home', 'hands-on', 'review:',
    ],
  },
  {
    slug: 'mobile-technology',
    name: 'Mobile Technology',
    scope: 'tech',
    keywords: [
      'android', 'ios', 'iphone', 'pixel', 'samsung galaxy', 'smartphone', 'mobile app',
      'kotlin', 'swift', '5g', 'play store', 'app store', 'snapdragon',
    ],
  },
  {
    slug: 'databases',
    name: 'Databases',
    scope: 'tech',
    keywords: [
      'database', 'postgres', 'postgresql', 'supabase', 'mysql', 'sqlite', 'redis',
      'mongodb', 'clickhouse', 'duckdb', 'vector database', 'pgvector', 'sql', 'nosql',
    ],
  },
  {
    slug: 'developer-tools',
    name: 'Developer Tools',
    scope: 'tech',
    keywords: [
      'developer tool', 'devtools', 'ide', 'vs code', 'vscode', 'cursor', 'neovim',
      'cli', 'terminal', 'debugger', 'profiler', 'linter', 'testing framework', 'vitest', 'playwright',
    ],
  },
  {
    slug: 'research-papers',
    name: 'Research Papers',
    scope: 'tech',
    keywords: [
      'arxiv', 'research paper', 'preprint', 'whitepaper', 'technical report', 'peer-reviewed',
      'neurips', 'icml', 'iclr', 'cvpr', 'acl ', 'ablation study', 'state-of-the-art',
    ],
  },

  // ---- General News Categories (8) ----
  {
    slug: 'india-news',
    name: 'India News',
    scope: 'general',
    keywords: [
      'india', 'delhi', 'mumbai', 'bengaluru', 'hyderabad', 'chennai', 'kolkata',
      'parliament', 'supreme court', 'rbi', 'modi', 'rupee', 'lok sabha', 'rajya sabha',
      'isro', 'maharashtra', 'tamil nadu', 'karnataka', 'kerala', 'uttar pradesh',
    ],
  },
  {
    slug: 'world-news',
    name: 'World News',
    scope: 'general',
    keywords: [
      'world news', 'united nations', 'nato', 'european union', 'ukraine', 'russia',
      'china', 'middle east', 'us president', 'white house', 'uk parliament', 'summit',
      'diplomat', 'geopolitics', 'ceasefire', 'global',
    ],
  },
  {
    slug: 'business-economy',
    name: 'Business & Economy',
    scope: 'general',
    keywords: [
      'sensex', 'nifty', 'stock market', 'gdp', 'inflation', 'interest rate', 'central bank',
      'federal reserve', 'economy', 'trade', 'tariff', 'revenue', 'quarterly profit',
      'banking', 'oil price', 'gold price', 'investment', 'markets', 'finance',
    ],
  },
  {
    slug: 'politics',
    name: 'Politics',
    scope: 'general',
    keywords: [
      'election', 'minister', 'government', 'policy', 'bill passed', 'legislation',
      'coalition', 'senate', 'congress', 'governor', 'prime minister', 'cabinet', 'vote',
    ],
  },
  {
    slug: 'sports',
    name: 'Sports',
    scope: 'general',
    keywords: [
      'cricket', 'ipl', 'test match', 'world cup', 'football', 'fifa', 'premier league',
      'tennis', 'badminton', 'olympics', 'formula 1', 'f1 ', 'nba', 'tournament', 'coach', 'wicket',
    ],
  },
  {
    slug: 'entertainment',
    name: 'Entertainment',
    scope: 'general',
    keywords: [
      'movie', 'film', 'bollywood', 'hollywood', 'netflix', 'cinema', 'box office',
      'actor', 'director', 'album', 'concert', 'trailer', 'series', 'streaming', 'celebrity',
    ],
  },
  {
    slug: 'health-lifestyle',
    name: 'Health & Lifestyle',
    scope: 'general',
    keywords: [
      'health', 'hospital', 'vaccine', 'medical', 'disease', 'nutrition', 'mental health',
      'fitness', 'who ', 'wellness', 'doctor', 'diet', 'cancer', 'travel', 'weather',
    ],
  },
  {
    slug: 'education-careers',
    name: 'Education & Careers',
    scope: 'general',
    keywords: [
      'exam', 'university', 'college', 'student', 'scholarship', 'admission', 'jee',
      'neet', 'upsc', 'cbse', 'jobs', 'hiring', 'layoff', 'campus', 'degree', 'career',
    ],
  },
];

const SOURCE_CATEGORY_TO_SLUG = new Map(
  CATEGORY_RULES.map((c) => [c.name.toLowerCase(), c.slug])
);

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordMatches(haystack, kw) {
  const cleanKw = kw.trim();
  if (!cleanKw) return false;
  // Use word-boundary matching for single words/short tokens so 'ide' doesn't match 'residents',
  // 'unity' doesn't match 'community', and 'go' doesn't match 'going'.
  if (!cleanKw.includes(' ') && /^[a-z0-9.+-]+$/i.test(cleanKw)) {
    const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(cleanKw)}(?:$|[^a-z0-9])`, 'i');
    return pattern.test(haystack);
  }
  return haystack.includes(cleanKw);
}

/**
 * Classifies an article into one or more category slugs.
 * Respects `sourceScope` ('tech' | 'general') so general news never falsely defaults to 'programming'.
 */
export function classifyArticle({
  title = '',
  description = '',
  sourceCategory = '',
  sourceScope = 'tech',
  rawCategories = [],
}) {
  const haystack = ` ${title} ${description} ${rawCategories.join(' ')} `.toLowerCase();
  const matched = new Set();

  for (const rule of CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (keywordMatches(haystack, kw)) {
        matched.add(rule.slug);
        break;
      }
    }
  }

  const defaultSlug = SOURCE_CATEGORY_TO_SLUG.get((sourceCategory || '').toLowerCase());
  if (matched.size === 0 && defaultSlug) {
    matched.add(defaultSlug);
  } else if (defaultSlug && matched.size < 3) {
    const specializedDefaults = new Set([
      'research-papers',
      'cybersecurity',
      'space-technology',
      'gaming',
      'mobile-technology',
      'india-news',
      'world-news',
      'business-economy',
      'sports',
    ]);
    if (specializedDefaults.has(defaultSlug)) {
      matched.add(defaultSlug);
    }
  }

  if (matched.size === 0) {
    matched.add(sourceScope === 'general' ? 'world-news' : 'programming');
  }

  return Array.from(matched).slice(0, 5);
}
