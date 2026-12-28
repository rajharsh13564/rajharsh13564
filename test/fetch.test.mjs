import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchProfile, main } from '../profile/fetch.mjs'

test('the CLI exits successfully without a token', async t => {
  const log = t.mock.method(console, 'log', () => {})
  await main('')
  assert.match(log.mock.calls[0].arguments[0], /GITHUB_TOKEN/)
})

test('a full year of activity and paginated public repos, excluding forks from stars and bytes', async () => {
  const last = { hasNextPage: false }
  const language = (name, size) => ({ node: { name }, size })
  const user = {
    followers: { totalCount: 4 },
    contributionsCollection: {
      totalCommitContributions: 9,
      totalPullRequestContributions: 2,
      totalIssueContributions: 1,
      contributionCalendar: {
        totalContributions: 12,
        weeks: [
          { contributionDays: [{ date: '2024-03-02', contributionCount: 0, contributionLevel: 'NONE' }] },
          { contributionDays: [{ date: '2024-03-03', contributionCount: 12, contributionLevel: 'FOURTH_QUARTILE' }] },
        ],
      },
    },
    repositories: {
      totalCount: 3,
      pageInfo: { hasNextPage: true, endCursor: 'nextRepo' },
      nodes: [
        { id: 'a', isFork: true, stargazerCount: 40, languages: { edges: [language('C', 10)], pageInfo: last } },
        { id: 'b', isFork: false, stargazerCount: 1, languages: {
          edges: [language('Java', 20)], pageInfo: { hasNextPage: true, endCursor: 'nextLang' },
        } },
      ],
    },
  }
  const replies = [
    { user },
    { node: { languages: { edges: [language('CSS', 80)], pageInfo: last } } },
    { user: { repositories: { pageInfo: last, nodes: [
      { id: 'c', isFork: false, stargazerCount: 7, languages: { edges: [language('Java', 30)], pageInfo: last } },
    ] } } },
  ]
  const calls = []
  const request = async (url, options) => {
    assert.equal(url, 'https://api.github.com/graphql')
    assert.equal(options.headers.authorization, 'Bearer test')
    calls.push(JSON.parse(options.body))
    return Response.json({ data: replies.shift() })
  }
  const now = new Date('2024-03-03T05:10:11Z')
  const result = await fetchProfile('example', 'test', request, now)
  assert.match(calls[0].query, /privacy: PUBLIC/)
  assert.match(calls[0].query, /ownerAffiliations: \[OWNER\]/)
  assert.equal(calls[0].variables.from, '2023-03-05T00:00:00.000Z')
  assert.equal(calls[0].variables.to, now.toISOString())
  assert.deepEqual(calls[1].variables, { id: 'b', after: 'nextLang' })
  assert.equal(calls[2].variables.after, 'nextRepo')
  assert.equal(calls[2].variables.first, false)
  assert.equal(result.username, 'example')
  assert.equal(result.asOf, '2024-03-03')
  assert.equal(result.total, 12)
  assert.deepEqual(result.calendar, [
    { date: '2024-03-02', count: 0, level: 0 },
    { date: '2024-03-03', count: 12, level: 4 },
  ])
  assert.deepEqual(result.stats, { commits: 9, prs: 2, issues: 1, repos: 3, stars: 8, followers: 4 })
  assert.deepEqual({ ...result.languages }, { Java: 50, CSS: 80 })
})

test('HTTP or GraphQL errors reject partial results', async () => {
  const unauthorized = () => new Response(null, { status: 401 })
  const partial = () => Response.json({ data: { user: {} }, errors: [{ message: 'Access denied' }] })
  await assert.rejects(fetchProfile('example', 'test', unauthorized), /401/)
  await assert.rejects(fetchProfile('example', 'test', partial), /Access denied/)
})
