/* =====================================================================
   THE AGENT SERIES
   One list feeds the Agents section on the desktop site (index.html) and
   the Agent series block in the phone app (m/index.html). The interactive
   parts (the Claude and phone walkthrough, the Beacon screens) are drawn
   by assets/agents-ui.js.

   To add the next agent: copy an entry, give it the next number, fill in
   its facts. Every fact here must be true and checkable. Paths are
   relative to the site root.
   ===================================================================== */
window.DKB_AGENTS = [
  {
    no: '01',
    k: 'campaignops',
    name: 'Campaign Ops',
    status: 'Live on the Google Ads API',
    line: 'Watches Google Ads around the clock, drafts the fix, and changes nothing until a person approves it on their phone.',
    /* [number, label, short label for the phone app] */
    proof: [
      ['5', 'issues found in a real test account', 'issues found'],
      ['3 min', 'from proposal to verified change', 'to a verified change'],
      ['$0', 'spent, test accounts cannot spend', 'spent'],
      ['115', 'automated tests', 'automated tests']
    ],
    stack: ['MCP server', 'Claude', 'Google Ads API', 'Cloudflare', 'Passkeys'],
    /* the walkthrough: Claude asks, the agent proposes, the phone approves.
       The first proposal is the real flagged headline from the live run. */
    stage: {
      ask: 'Check the Campaign Ops Lab account and fix anything wasting money.',
      tools: ['read campaign performance, last 30 days', 'screen ad copy for Fair Housing', 'send 3 proposals for approval'],
      answer: 'Three changes are on your phone. Nothing changes until you approve them.',
      account: 'Campaign Ops Lab, test account',
      proposals: [
        { kind: 'Ad copy', tone: 'flare', where: 'Search, Generic', title: 'Rewrite a headline', before: 'Ideal for Young Professionals', after: 'Resort-Style Pool Community', why: 'Fails the Fair Housing screen: it describes people, not the home.', done: 'Headline rewritten' },
        { kind: 'Keywords', tone: 'volt', where: 'Search, Generic', title: 'Add 2 negative keywords', body: 'jobs, free', why: '41 clicks and no conversions in 30 days.', done: '2 negative keywords added' },
        { kind: 'Keywords', tone: 'orchid', where: 'Search, Generic', title: 'Pause a keyword', body: 'luxury studio', why: '$38 spent with no conversions in 30 days.', done: 'Keyword paused' }
      ]
    },
    page: 'agents/campaign-ops/',
    demo: 'https://debashishkumarbora.github.io/campaign-ops/',
    repo: 'https://github.com/DebashishKumarBora/campaign-ops-mcp'
  },
  {
    no: '02',
    k: 'beacon',
    name: 'Beacon',
    status: 'New, in progress',
    tone: 'new',
    line: 'Asks AI platforms the questions renters ask, then shows which communities get named, whether the facts are right, and what to fix first.',
    plats: ['ChatGPT', 'Google AI Overviews', 'Google AI Mode', 'Gemini', 'Perplexity', 'Claude', 'Grok'],
    proof: [
      ['7', 'AI platforms checked', 'AI platforms'],
      ['11', 'renter questions per area', 'renter questions'],
      ['18', 'website checks for AI', 'website checks']
    ],
    stack: ['Apps Script', 'Claude API', 'Fair Housing screen'],
    /* screenshots of the live demo, on sample data for fictional communities */
    shots: { desk: 'images/agents/beacon/desk.webp', phone: 'images/agents/beacon/phone.webp' },
    gallery: [
      { t: 'Every answer, fact-checked', img: 'images/agents/beacon/g-answer.webp', view: 'answers' },
      { t: 'Who AI names instead', img: 'images/agents/beacon/g-comp.webp', view: 'competitors' },
      { t: 'Fixes, drafted and screened', img: 'images/agents/beacon/g-fixes.webp', view: 'fixes' }
    ],
    /* the phone app shows these as swipeable screens */
    screens: [
      { t: 'Visibility score', img: 'images/mshots/beacon-1.webp', view: '' },
      { t: '7 AI platforms', img: 'images/mshots/beacon-2.webp', view: '' },
      { t: 'Every answer, fact-checked', img: 'images/mshots/beacon-3.webp', view: 'answers' },
      { t: 'Fixes, drafted', img: 'images/mshots/beacon-4.webp', view: 'fixes' }
    ],
    demo: 'https://debashishkumarbora.github.io/demos/beacon/'
  },
  {
    no: '03',
    k: 'shortlist',
    name: 'Shortlist',
    status: 'Live, version 0.5.1',
    tone: 'new',
    line: 'Finds jobs every hour, writes a true CV and cover letter for each one, applies only after you approve, and emails the recruiter from your own Gmail.',
    proof: [
      ['1 tap', 'apply kit: CV, letter and email', 'apply kit'],
      ['3', 'ATS parsers it checks a CV against', 'ATS checks'],
      ['$0', 'to run, on free tools', 'to run']
    ],
    stack: ['TypeScript', 'Cloudflare', 'Apps Script', 'Chrome helper'],
    /* screenshots of the live app, on sample data for made-up companies */
    shots: { desk: 'images/agents/shortlist/desk.webp', phone: 'images/agents/shortlist/phone.webp', alt: 'Shortlist overview: today\u2019s best job matches, each scored against the CV' },
    gallery: [
      { t: 'A true CV for every job', img: 'images/agents/shortlist/g-kit.webp', view: '' },
      { t: 'Recruiter emails, with replies sorted', img: 'images/agents/shortlist/g-outreach.webp', view: '' },
      { t: 'Interview prep with practice', img: 'images/agents/shortlist/g-prep.webp', view: '' }
    ],
    screens: [
      { t: 'Today\u2019s best matches', img: 'images/mshots/shortlist-1.webp', view: '' },
      { t: 'Jobs you can apply to', img: 'images/mshots/shortlist-2.webp', view: '' },
      { t: 'Recruiter replies', img: 'images/mshots/shortlist-3.webp', view: '' },
      { t: 'Interview prep', img: 'images/mshots/shortlist-4.webp', view: '' }
    ],
    demo: 'https://debashishkumarbora.github.io/shortlist/',
    repo: 'https://github.com/DebashishKumarBora/shortlist'
  }
];
