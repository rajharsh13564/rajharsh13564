import assert from 'node:assert/strict'
import { test } from 'node:test'
import sax from 'sax'
import { fetchFeed } from '../profile/feed.mjs'
import { recentActivity, relativeDate } from '../profile/recent-activity.mjs'

const range = { from: '2024-01-01T00:00:00Z', to: '2024-12-31T23:59:59Z' }
const repository = { id: 'demo', nameWithOwner: 'team/demo', visibility: 'PUBLIC' }
const hidden = { id: 'hidden', nameWithOwner: 'private/name', visibility: 'PRIVATE' }
const user = {
  id: 'me',
  pullRequests: { nodes: [] },
  issues: { nodes: [] },
  contributionsCollection: { commitContributionsByRepository: [], pullRequestReviewContributions: { nodes: [] } },
}

test('the four newest public events exclude restricted work and duplicate merge commits', async () => {
  const profile = structuredClone(user)
  profile.pullRequests.nodes.push({
    number: 2, title: 'Feature', repository, createdAt: '2024-10-01', mergedAt: '2024-12-20', mergeCommit: { oid: 'merged' },
  })
  profile.issues.nodes.push(
    { title: 'Secret', repository: hidden, createdAt: '2024-12-30', number: 1 },
    { title: 'Bug', repository, createdAt: '2024-12-16', number: 17 },
  )
  profile.contributionsCollection.pullRequestReviewContributions.nodes.push(
    { isRestricted: true, occurredAt: '2024-12-30', repository },
    { isRestricted: false, occurredAt: '2024-12-22', repository, pullRequest: { number: 3, title: 'Tests' } },
  )
  for (const repo of [hidden, repository]) {
    profile.contributionsCollection.commitContributionsByRepository.push({
      repository: repo, contributions: { nodes: [{ occurredAt: '2024-12-20' }] },
    })
  }
  const commits = ['merged', 'abcde012345', 'abcde012345'].map(oid => ({
    oid, committedDate: '2024-12-20T01:00:00Z', messageHeadline: 'Add a test',
  }))
  const owned = [{ ...repository, createdAt: '2024-10-01' }, { ...hidden, createdAt: '2024-12-29' }]
  const feed = await fetchFeed(profile, owned, range, async (query, variables) => {
    assert.deepEqual(variables.ids, ['demo'])
    return { nodes: [null, { ...repository, defaultBranchRef: { target: { history: { nodes: commits } } } }] }
  })
  assert.deepEqual(feed.map(e => e.kind), ['review', 'commit', 'merge', 'issue'])
  assert.equal(feed[1].sha, 'abcde012345')
  assert.equal(feed[2].at, '2024-12-20')
  assert.doesNotMatch(JSON.stringify(feed), /Secret|private/)
})

test('new public repositories, forks and opened PRs respect the time window', async () => {
  const profile = structuredClone(user)
  profile.pullRequests.nodes.push({ repository, createdAt: '2024-05-01', number: 8, title: 'Fix docs' })
  const feed = await fetchFeed(profile, [
    { ...repository, createdAt: '2024-04-01' },
    { ...repository, nameWithOwner: 'me/clone', isFork: true, createdAt: '2024-06-01' },
    { ...repository, createdAt: '2023-12-31' },
    { ...repository, createdAt: '2025-01-01' },
  ], range, assert.fail)
  assert.deepEqual(feed.map(e => e.kind), ['fork', 'pr', 'repo'])
})

test('relative dates use the UTC day of the snapshot', () => {
  assert.equal(relativeDate('2024-03-01T00:15:00Z', '2024-03-01'), 'today')
  assert.equal(relativeDate('2024-02-29T23:59:59Z', '2024-03-01'), 'yesterday')
  assert.equal(relativeDate('2024-02-28T08:00:00Z', '2024-03-01'), '2 days ago')
  assert.equal(relativeDate('2023-09-30', '2024-03-01'), 'Sep 30, 2023')
})

test('a live empty feed never shows sample events, and offline examples are labelled', async () => {
  for (const mode of ['dark', 'light']) {
    const empty = await recentActivity(mode, { feed: [] }).image
    assert.match(empty, /No public activity/)
    assert.doesNotMatch(empty, /Sample data|HEAD|example\//)
    const sample = recentActivity(mode, {})
    assert.match(sample.alt, /Sample data/)
    assert.match(await sample.image, />Sample data<\/text>/)
  }
})

test('commit subjects are escaped, kept on one line and clipped only on the card', async () => {
  const card = recentActivity('dark', { asOf: '2024-12-20', feed: [{
    kind: 'commit', repo: 'me/demo', at: '2024-12-20', sha: 'abcde0123456',
    title: 'Fix <image> & "quotes"\u0000\n' + 'Long title '.repeat(10) + 'ending',
  }] })
  const xml = await card.image
  sax.parser(true).write(xml).close()
  assert.match(xml, /&lt;image&gt; &amp; &quot;quotes&quot;/)
  assert.doesNotMatch(xml, /<image>|abcde0123456/)
  assert.match(xml, /…<\/text>/)
  assert.match(card.alt, /abcde01.*ending/)
})
