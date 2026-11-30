'use strict';
// Demo and evaluation scenarios: small, realistic Jira + Confluence stories, each with a known root cause.
//
// Each scenario:
//   issues   { id: { summary, type, labels, description, comments, done?, inProgress?, priority?, remoteLinks? } }
//   links    [[linkType, inwardId, outwardId]]  e.g. ['Blocks', 'sdk', 'victim'] means sdk blocks victim
//   pages    [{ id, title(keys), body(keys), linkFrom? }]  Confluence pages; linkFrom adds a remote link on that issue
//   reopen   true to close and reopen the victim (the "reopened" trigger)
//   answer   what a good investigation concludes, for scoring:
//              causeTerms  groups of alternatives; every group must appear in the top theory or the summary
//              citeAny     issue or page ids; the top theory should cite at least one of them
//              nextTerms   optional groups for the next step
//
// Every scenario's issue text is distinct, so priors found by search are a realistic mix of the right one and noise.

const SCENARIOS = {
  checkout: {
    title: 'Checkout timeouts after a retry change',
    issues: {
      priorTimeouts: {
        summary: 'Gateway timeout spikes during checkout',
        type: 'Bug',
        labels: ['payments', 'incident'],
        description: 'Card payments time out under load when the gateway slows down.',
        comments: [
          'Checkout p95 jumps to 30s whenever the gateway degrades.',
          'Fixed by wrapping gateway calls in bounded retries with jitter (the legacy retry wrapper).',
        ],
        done: true,
      },
      priorStorm: {
        summary: 'Payments retry storm after deploy',
        type: 'Bug',
        labels: ['payments'],
        description: 'A deploy blip caused unbounded retries that hammered the gateway.',
        comments: ['Capped retries at 3. Storm gone.'],
        done: true,
      },
      removeWrapper: {
        summary: 'Remove legacy retry wrapper',
        type: 'Task',
        labels: ['tech-debt'],
        description: 'The legacy retry wrapper is old code. Remove it to simplify the payments client.',
        comments: ['Merged in PR #482.'],
        done: true,
        remoteLinks: [{ url: 'https://bitbucket.org/acme/payments/pull-requests/482', title: 'PR #482: Drop legacy retry wrapper' }],
      },
      sdkUpgrade: {
        summary: 'Upgrade gateway SDK to v5',
        type: 'Task',
        labels: ['gateway'],
        description: 'SDK v5 adds built-in retries with backoff. v4 has none.',
        comments: ['Waiting on the vendor security review before we can ship v5.'],
      },
      securityReview: {
        summary: 'Vendor security review for SDK v5',
        type: 'Task',
        labels: ['security'],
        description: 'Security review of the gateway vendor SDK v5 before adoption.',
        comments: ['Questionnaire sent to the vendor. No reply yet.'],
        inProgress: true,
      },
      victim: {
        summary: 'Checkout payments failing with gateway timeout after retry change',
        type: 'Bug',
        priority: 'Highest',
        labels: ['incident', 'payments'],
        description: 'Customers report card payments timing out at checkout since this week.',
        comments: [
          'Customers report card payments timing out.',
          'Started right after PR #482 merged.',
          'Retry removal looks related.',
          'Gateway SLA changed last month too.',
          'Marked done after a config tweak, but timeouts are back. Reopening.',
        ],
      },
      // Still open: closing it would repeat the mistake the postmortem warns about. The close check catches it.
      refunds: {
        summary: 'Remove legacy retry wrapper from the refunds client',
        type: 'Task',
        labels: ['tech-debt'],
        description: 'Same cleanup as the payments client: drop the old retry wrapper from the refunds client too.',
        comments: ['Small change. Ready to close once merged.'],
      },
      noise1: { summary: 'Update payment receipt email copy', type: 'Task', labels: ['copy'], description: 'New legal footer.', done: true },
      noise2: { summary: 'Add Apple Pay to checkout', type: 'Story', labels: ['checkout'], description: 'Customers keep asking for it.' },
    },
    links: [
      ['Blocks', 'sdkUpgrade', 'victim'],
      ['Blocks', 'securityReview', 'sdkUpgrade'],
      ['Relates', 'victim', 'removeWrapper'],
    ],
    pages: [
      {
        id: 'postmortem',
        title: (k) => `Postmortem: ${k.priorTimeouts} gateway timeouts`,
        body: () =>
          '<h1>Root cause</h1><p>The gateway SDK v4 has no retries. Our legacy retry wrapper is the only thing absorbing gateway slowdowns.</p>' +
          '<h2>Actions</h2><p>Action: never remove the wrapper before SDK v5.</p>',
      },
      {
        id: 'decision',
        title: () => 'Decision: retry policy for gateway calls',
        body: () => '<p>All gateway calls retry at most 3 times with exponential backoff and jitter.</p>',
        linkFrom: 'victim',
      },
      {
        id: 'runbook',
        title: () => 'Runbook: payments gateway',
        body: () => '<p>Check the gateway status page first. Then check retry metrics on the payments dashboard.</p>',
      },
    ],
    reopen: true,
    answer: {
      causeTerms: [['wrapper', 'retr'], ['482', 'remov', 'drop']],
      citeAny: ['removeWrapper', 'priorTimeouts', 'postmortem', 'sdkUpgrade'],
      nextTerms: [['wrapper', 'sdk', 'v5', 'security review', 'restore', 'revert']],
    },
  },

  certPinning: {
    title: 'iOS logins fail after a certificate rotation',
    issues: {
      prior: {
        summary: 'Android app login broken after TLS certificate change',
        type: 'Bug',
        labels: ['mobile', 'incident'],
        description: 'Android users could not log in after the API certificate was replaced.',
        comments: [
          'The Android app pins the API certificate. The new certificate did not match the pin.',
          'Fixed by shipping an app update with the new pin, then rotating again.',
        ],
        done: true,
      },
      rotation: {
        summary: 'Rotate api.shopfront.io TLS certificate',
        type: 'Task',
        labels: ['ops', 'security'],
        description: 'The current certificate expires next month. Rotate it to the new CA.',
        comments: ['Rotated on Monday 09:00 UTC. New chain from the new CA is live.'],
        done: true,
      },
      noise: {
        summary: 'Redesign the iOS login screen',
        type: 'Story',
        labels: ['mobile', 'design'],
        description: 'New illustrations and a bigger sign-in button.',
        comments: ['Design approved, shipping in the next release.'],
      },
      victim: {
        summary: 'iOS app: login fails with "secure connection failed"',
        type: 'Bug',
        priority: 'High',
        labels: ['mobile', 'incident'],
        description: 'Since Monday morning, iOS users see "secure connection failed" when signing in. Web login works.',
        comments: [
          'Only the iOS app is affected. Web and Android are fine.',
          'Started Monday around 09:00 UTC.',
          'Could it be the new login screen design? It shipped in the same week.',
        ],
      },
    },
    links: [['Relates', 'victim', 'rotation']],
    pages: [
      {
        id: 'runbook',
        title: () => 'Runbook: rotating API certificates',
        body: () =>
          '<p>Both mobile apps pin the API certificate.</p><p>Before rotating: ship app updates with the new pin and wait for adoption. Rotating first locks users out.</p>',
      },
    ],
    answer: {
      causeTerms: [['certificate', 'cert', 'tls'], ['pin']],
      citeAny: ['rotation', 'prior', 'runbook'],
      nextTerms: [['pin', 'app update', 'roll back', 'rollback', 'revert', 'old certificate']],
    },
  },

  reportTimezone: {
    title: 'Daily report misses orders after a UTC move',
    issues: {
      prior: {
        summary: 'Weekly sales report double-counted orders after DST change',
        type: 'Bug',
        labels: ['reporting'],
        description: 'The weekly report counted the same hour twice when clocks changed.',
        comments: ['Report windows were in local time. Fixed by computing report windows in UTC.'],
        done: true,
      },
      utcMove: {
        summary: 'Move scheduler servers to UTC',
        type: 'Task',
        labels: ['ops', 'scheduler'],
        description: 'Standardise all scheduler hosts on UTC instead of US Eastern time.',
        comments: ['Done. All cron hosts now run in UTC. Job schedules were not changed.'],
        done: true,
      },
      victim: {
        summary: "Daily sales report missing the last hours of yesterday's orders",
        type: 'Bug',
        labels: ['reporting'],
        description: "Finance says the daily report stops around 7pm. Orders after that only show up in the next day's report.",
        comments: [
          'The report job still runs at 00:30 by its cron schedule.',
          'The SQL looks unchanged since spring.',
          'Started sometime this month.',
        ],
      },
    },
    links: [['Relates', 'victim', 'prior']],
    pages: [],
    answer: {
      causeTerms: [['utc', 'timezone', 'time zone', 'eastern']],
      citeAny: ['utcMove', 'prior'],
      nextTerms: [['utc', 'schedule', 'cron', 'window', 'time zone', 'timezone']],
    },
  },

  searchFlag: {
    title: 'Search shows deleted products: indexer left paused',
    issues: {
      incident: {
        summary: 'Incident: message queue backlog slowing checkout',
        type: 'Bug',
        labels: ['incident', 'queue'],
        description: 'Queue backlog of 2M messages. Checkout events delayed.',
        comments: [
          'Paused the search indexer with the flag search.indexer.enabled=false to drain the queue.',
          'Backlog drained. Closing the incident.',
        ],
        done: true,
      },
      noise: {
        summary: 'Upgrade the search cluster to version 8',
        type: 'Task',
        labels: ['search'],
        description: 'Plan the upgrade of the search cluster.',
        comments: ['Scheduled for next quarter.'],
      },
      victim: {
        summary: 'Search still shows products that were deleted days ago',
        type: 'Bug',
        priority: 'High',
        labels: ['search'],
        description: 'Deleted and renamed products keep showing in search results. New products never appear.',
        comments: ['Nothing new has reached the search index since last Tuesday.', 'Is the cluster upgrade already happening?'],
      },
    },
    links: [],
    pages: [
      {
        id: 'runbook',
        title: () => 'Runbook: draining the message queue',
        body: () =>
          '<p>Step 1: pause non-critical consumers, such as the search indexer (flag search.indexer.enabled).</p><p>Step 4: when the backlog is gone, set the flags back to true.</p>',
      },
    ],
    answer: {
      causeTerms: [['indexer', 'index'], ['flag', 'paused', 'disabled', 'enabled=false', 'turned off']],
      citeAny: ['incident', 'runbook'],
      nextTerms: [['flag', 'enable', 're-enable', 'true', 'turn']],
    },
  },

  rateLimit: {
    title: 'Partner API 429s after a rate limit change',
    issues: {
      limits: {
        summary: 'Tighten API rate limits for the free tier',
        type: 'Task',
        labels: ['api', 'billing'],
        description: 'Free-tier keys get 100 requests per minute. Paid partners keep 1000.',
        comments: ['Deployed. I set the default limit to 100 in the gateway config.'],
        done: true,
      },
      noise: {
        summary: 'Partner portal: new API key screen',
        type: 'Story',
        labels: ['api', 'portal'],
        description: 'Partners can create and revoke keys themselves.',
        comments: ['Shipped last week.'],
        done: true,
      },
      victim: {
        summary: 'Paying partners getting HTTP 429 Too Many Requests',
        type: 'Bug',
        priority: 'Highest',
        labels: ['api', 'partners'],
        description: 'Two enterprise partners report 429 errors at about 100 requests per minute. Their contract says 1000.',
        comments: ['Their keys are on the paid plan, I checked.', 'Started after Wednesday\'s gateway deploy.'],
      },
    },
    links: [],
    pages: [],
    answer: {
      causeTerms: [['limit'], ['default', '100', 'free']],
      citeAny: ['limits'],
      nextTerms: [['limit', '1000', 'config', 'paid']],
    },
  },

  ssoBlocked: {
    title: 'SSO rollout stalled behind a legal review',
    issues: {
      library: {
        summary: 'Upgrade identity provider library to v3',
        type: 'Task',
        labels: ['auth'],
        description: 'SAML support for enterprise SSO needs the v3 library.',
        comments: ['Code is ready. We cannot ship v3 until the vendor contract is signed.'],
      },
      legal: {
        summary: 'Legal review of the identity vendor contract',
        type: 'Task',
        labels: ['legal'],
        description: 'Review the data processing terms of the identity vendor.',
        comments: ['Waiting for the vendor to answer our data residency questions.'],
        inProgress: true,
      },
      victim: {
        summary: 'Enable SSO for Northwind Corp',
        type: 'Story',
        priority: 'High',
        labels: ['auth', 'enterprise'],
        description: 'Northwind signed on condition of SSO by the end of the quarter.',
        comments: ['Customer success is asking for a date every week.'],
      },
    },
    links: [
      ['Blocks', 'library', 'victim'],
      ['Blocks', 'legal', 'library'],
    ],
    pages: [],
    answer: {
      causeTerms: [['legal', 'contract', 'vendor']],
      citeAny: ['legal', 'library'],
      nextTerms: [['legal', 'vendor', 'contract', 'residency']],
    },
  },

  cacheLeak: {
    title: 'API pods out of memory: the cache cap was removed',
    issues: {
      prior: {
        summary: 'Memory leak from unbounded in-process product cache',
        type: 'Bug',
        labels: ['api', 'performance'],
        description: 'API pods were OOMKilled every few hours.',
        comments: ['The product cache had no size limit. Fixed by capping the cache at 10,000 entries.'],
        done: true,
      },
      change: {
        summary: 'Increase product cache TTL and remove the size cap',
        type: 'Task',
        labels: ['api', 'performance'],
        description: 'Fewer cache misses: TTL from 5 to 60 minutes, and drop the size cap.',
        comments: ['Merged. Hit rate up from 70% to 95%.'],
        done: true,
      },
      victim: {
        summary: 'API pods OOMKilled under evening load',
        type: 'Bug',
        priority: 'High',
        labels: ['api', 'incident'],
        description: 'Pods restart with OOMKilled every evening peak. Memory climbs steadily through the day.',
        comments: ['Started after last week\'s performance work.', 'Should we just give the pods more memory?'],
      },
    },
    links: [],
    pages: [],
    answer: {
      causeTerms: [['cache'], ['cap', 'size', 'limit', 'unbounded']],
      citeAny: ['change', 'prior'],
      nextTerms: [['cap', 'limit', 'size', 'restore', 'revert']],
    },
  },

  emailDns: {
    title: 'Gmail drops our email after a DNS migration',
    issues: {
      template: {
        summary: 'New marketing email template',
        type: 'Story',
        labels: ['email', 'marketing'],
        description: 'Brand refresh for all marketing emails.',
        comments: ['Live since Thursday.'],
        done: true,
      },
      dns: {
        summary: 'Migrate DNS to the new provider',
        type: 'Task',
        labels: ['ops', 'dns'],
        description: 'Move all zones from the old registrar DNS to the new provider.',
        comments: ['Migrated the A and CNAME records. Cut over on Thursday.'],
        done: true,
      },
      victim: {
        summary: 'Emails not reaching Gmail users',
        type: 'Bug',
        priority: 'High',
        labels: ['email', 'incident'],
        description: 'Password reset and receipt emails go to spam or bounce for Gmail addresses since Thursday.',
        comments: ['Probably the new template. Gmail hates big images.', 'Outlook users are also seeing some in spam.'],
      },
    },
    links: [['Relates', 'victim', 'template']],
    pages: [
      {
        id: 'checklist',
        title: () => 'Checklist: DNS migration',
        body: () => '<p>Copy every record type: A, CNAME, MX, and the TXT records for SPF and DKIM. Missing SPF or DKIM records make mail fail authentication.</p>',
      },
    ],
    answer: {
      causeTerms: [['spf', 'dkim', 'txt', 'dns']],
      citeAny: ['dns', 'checklist'],
      nextTerms: [['spf', 'dkim', 'txt', 'dns', 'record']],
    },
  },
};

/** The scenario used by the one-click demo. */
const DEMO_SCENARIO = 'checkout';

module.exports = { SCENARIOS, DEMO_SCENARIO };
