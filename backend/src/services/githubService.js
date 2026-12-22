function parseGithubRepo(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  const trimmed = rawUrl.trim().replace(/\.git$/, '').replace(/\/+$/, '')
  const urlMatch = trimmed.match(/github\.com\/([^/]+)\/([^/]+)/i)
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] }
  }
  const shortMatch = trimmed.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/)
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2] }
  }
  return null
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'PFE-Management-Platform-AI',
    },
  })
  if (!res.ok) return null
  return res.json()
}

export async function fetchGithubRepoContext(githubUrl) {
  const parsed = parseGithubRepo(githubUrl)
  if (!parsed) return null

  const base = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`
  try {
    const [repoInfo, languages, commits, branches, issues, readmeData] = await Promise.all([
      fetchJson(base),
      fetchJson(`${base}/languages`),
      fetchJson(`${base}/commits?per_page=8`),
      fetchJson(`${base}/branches?per_page=10`),
      fetchJson(`${base}/issues?state=open&per_page=5`),
      fetchJson(`${base}/readme`),
    ])

    if (!repoInfo) return null

    let readmeExcerpt = ''
    if (readmeData?.content) {
      try {
        readmeExcerpt = Buffer.from(readmeData.content, 'base64')
          .toString('utf8')
          .slice(0, 2000)
      } catch {
        readmeExcerpt = ''
      }
    }

    return {
      fullName: repoInfo.full_name,
      description: repoInfo.description || '',
      defaultBranch: repoInfo.default_branch,
      primaryLanguage: repoInfo.language,
      languages: languages ? Object.keys(languages) : [],
      openIssuesCount: repoInfo.open_issues_count ?? 0,
      updatedAt: repoInfo.updated_at,
      branches: Array.isArray(branches) ? branches.map((b) => b.name) : [],
      recentCommits: Array.isArray(commits)
        ? commits.map((c) => ({
            sha: String(c.sha || '').slice(0, 7),
            message: String(c.commit?.message || '').split('\n')[0],
            author: c.commit?.author?.name || 'Unknown',
            date: c.commit?.author?.date || '',
          }))
        : [],
      openIssues: Array.isArray(issues)
        ? issues.map((i) => ({
            number: i.number,
            title: i.title,
            isPR: Boolean(i.pull_request),
          }))
        : [],
      readmeExcerpt,
    }
  } catch {
    return null
  }
}
