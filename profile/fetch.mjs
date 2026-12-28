import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { fetchFeed } from './feed.mjs'

const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE']
const languageFields = `
  edges { size node { name } }
  pageInfo { hasNextPage endCursor }
`

const profileQuery = `
  query Profile($login: String!, $from: DateTime!, $to: DateTime!, $after: String, $first: Boolean!) {
    user(login: $login) {
      id
      followers @include(if: $first) { totalCount }
      pullRequests(first: 20, orderBy: {field: UPDATED_AT, direction: DESC}) @include(if: $first) {
        nodes { number title createdAt mergedAt mergeCommit { oid } repository { nameWithOwner visibility } }
      }
      issues(first: 12, orderBy: {field: CREATED_AT, direction: DESC}) @include(if: $first) {
        nodes { number title createdAt repository { nameWithOwner visibility } }
      }
      contributionsCollection(from: $from, to: $to) @include(if: $first) {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        commitContributionsByRepository(maxRepositories: 25) {
          repository { id visibility }
          contributions(first: 1) { nodes { occurredAt } }
        }
        pullRequestReviewContributions(first: 12) {
          nodes {
            isRestricted occurredAt repository { nameWithOwner visibility }
            pullRequest { number title }
          }
        }
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
      repositories(first: 50, after: $after, ownerAffiliations: [OWNER], privacy: PUBLIC) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          nameWithOwner
          visibility
          createdAt
          pushedAt
          isFork
          stargazerCount
          languages(first: 100) { ${languageFields} }
        }
      }
    }
  }
`

const languagesQuery = `
  query MoreLanguages($id: ID!, $after: String!) {
    node(id: $id) {
      ... on Repository {
        languages(first: 100, after: $after) { ${languageFields} }
      }
    }
  }
`

export async function fetchProfile(username, token, request = fetch, now = new Date()) {
  async function graphql(query, variables) {
    const response = await request('https://api.github.com/graphql', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) throw new Error(`GitHub GraphQL returned HTTP ${response.status}`)
    const { data, errors } = await response.json()
    if (errors?.length) throw new Error(errors.map(error => error.message).join('\n'))
    return data
  }

  // Include today and the preceding 364 UTC dates, even across a leap day.
  const start = new Date(now)
  start.setUTCHours(0, 0, 0, 0)
  start.setUTCDate(start.getUTCDate() - 364)
  const range = { login: username, from: start.toISOString(), to: now.toISOString() }
  const { user } = await graphql(profileQuery, { ...range, first: true })
  if (!user) throw new Error(`GitHub user not found: ${username}`)
  const activity = user.contributionsCollection
  const { totalContributions: total, weeks } = activity.contributionCalendar
  const calendar = weeks.flatMap(week => week.contributionDays).map(day => {
    const level = levels.indexOf(day.contributionLevel)
    if (level < 0) throw new Error(`Unknown contribution level on ${day.date}`)
    return { date: day.date, count: day.contributionCount, level }
  })

  // Count all owned public repositories, but don't attribute forks' code or stars.
  const languages = Object.create(null)
  const owned = []
  let stars = 0
  let repos = user.repositories
  while (true) {
    for (const repo of repos.nodes) {
      owned.push(repo)
      if (repo.isFork) continue
      stars += repo.stargazerCount
      let page = repo.languages
      while (page) {
        for (const { node, size } of page.edges) {
          languages[node.name] = (languages[node.name] ?? 0) + size
        }
        if (!page.pageInfo.hasNextPage) break
        const more = await graphql(languagesQuery, { id: repo.id, after: page.pageInfo.endCursor })
        page = more.node.languages
      }
    }
    if (!repos.pageInfo.hasNextPage) break
    const more = await graphql(profileQuery, { ...range, first: false, after: repos.pageInfo.endCursor })
    repos = more.user.repositories
  }

  const stats = {
    commits: activity.totalCommitContributions,
    prs: activity.totalPullRequestContributions,
    issues: activity.totalIssueContributions,
    stars,
    repos: user.repositories.totalCount,
    followers: user.followers.totalCount,
  }
  const feed = await fetchFeed(user, owned, range, graphql)
  return { username, asOf: range.to.slice(0, 10), calendar, total, stats, languages, feed }
}

export async function main(token = process.env.GITHUB_TOKEN?.trim()) {
  if (!token) {
    console.log('GITHUB_TOKEN is missing. Skipping fetch. Rendering will use cached or sample data.')
    return
  }

  const { username } = JSON.parse(await readFile(new URL('config.json', import.meta.url), 'utf8'))
  const profile = await fetchProfile(username, token)
  const folder = new URL('data/', import.meta.url)
  await mkdir(folder, { recursive: true })
  const temp = new URL(`github-${process.pid}.tmp`, folder)
  try {
    await writeFile(temp, JSON.stringify(profile, null, 2) + '\n')
    await rename(temp, new URL('github.json', folder))
  } finally {
    await rm(temp, { force: true })
  }
  console.log(`Fetched GitHub data for @${username} through ${profile.asOf}.`)
}

if (import.meta.main) await main()
