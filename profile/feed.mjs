// The contribution calendar groups commits by day. Look up the actual
// headlines and SHAs on each default branch, scoped to this author.
const historyQuery = `
  query RecentCommits($author: ID!, $ids: [ID!]!, $since: GitTimestamp!, $until: GitTimestamp!) {
    nodes(ids: $ids) {
      ... on Repository {
        visibility nameWithOwner
        defaultBranchRef {
          target {
            ... on Commit {
              history(first: 4, author: {id: $author}, since: $since, until: $until) {
                nodes { oid messageHeadline committedDate }
              }
            }
          }
        }
      }
    }
  }
`

const isPublic = repo => repo?.visibility === 'PUBLIC'
const newest = (a, b) => Date.parse(b.at) - Date.parse(a.at)

export async function fetchFeed(user, owned, { from, to }, graphql) {
  const events = []
  const merges = new Set()
  const start = Date.parse(from)
  const end = Date.parse(to)
  function add(kind, repo, at, details) {
    const time = Date.parse(at)
    if (!isPublic(repo) || !Number.isFinite(time) || time < start || time > end) return
    events.push({ kind, repo: repo.nameWithOwner, at, ...details })
  }

  // A merged PR replaces its opening event and any matching merge commit.
  for (const pr of user.pullRequests.nodes) {
    if (isPublic(pr.repository) && pr.mergeCommit?.oid) merges.add(pr.mergeCommit.oid)
    add(pr.mergedAt ? 'merge' : 'pr', pr.repository, pr.mergedAt ?? pr.createdAt,
      { number: pr.number, title: pr.title })
  }
  for (const issue of user.issues.nodes) {
    add('issue', issue.repository, issue.createdAt, { number: issue.number, title: issue.title })
  }
  const contributions = user.contributionsCollection
  for (const review of contributions.pullRequestReviewContributions.nodes) {
    if (review.isRestricted) continue
    const { number, title } = review.pullRequest
    add('review', review.repository, review.occurredAt, { number, title })
  }
  for (const repo of owned) add(repo.isFork ? 'fork' : 'repo', repo, repo.createdAt)

  // Include work outside the user's account, plus recently pushed personal
  // projects whose commits may not have reached the calendar yet.
  const recent = contributions.commitContributionsByRepository
    .filter(c => isPublic(c.repository) && c.contributions.nodes.length)
    .map(c => ({ id: c.repository.id, at: c.contributions.nodes[0].occurredAt }))
    .sort(newest)
  // Ignore inherited history on untouched forks, but include active forks.
  const pushed = owned.filter(r => isPublic(r) && Date.parse(r.pushedAt) >= start
    && (!r.isFork || Date.parse(r.pushedAt) > Date.parse(r.createdAt)))
    .map(r => ({ id: r.id, at: r.pushedAt })).sort(newest)
  const ids = [...new Set([...recent.slice(0, 8), ...pushed.slice(0, 4)].map(r => r.id))]
  if (ids.length) {
    const { nodes } = await graphql(historyQuery, { author: user.id, ids, since: from, until: to })
    for (const repo of nodes) {
      if (!isPublic(repo)) continue
      for (const commit of repo.defaultBranchRef?.target?.history?.nodes ?? []) {
        if (merges.has(commit.oid)) continue
        add('commit', repo, commit.committedDate, { sha: commit.oid, title: commit.messageHeadline })
      }
    }
  }

  // The same SHA may be present in several repositories, including forks.
  const seen = new Set()
  return events.sort(newest).filter(event => {
    const key = event.sha ?? [event.kind, event.repo, event.number].join(':')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 4)
}
