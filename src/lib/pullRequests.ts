/**
 * Recognises pull / merge request URLs so tasks can show them as PR links,
 * like a team links its ticket to the PR that implements it.
 */
const PR_PATTERNS: RegExp[] = [
  // github.com/owner/repo/pull/123
  /^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/i,
  // gitlab.com/group/project/-/merge_requests/123
  /^https?:\/\/(?:www\.)?gitlab\.com\/(.+?)\/([^/\s]+)\/-\/merge_requests\/(\d+)/i,
  // bitbucket.org/workspace/repo/pull-requests/123
  /^https?:\/\/(?:www\.)?bitbucket\.org\/([^/\s]+)\/([^/\s]+)\/pull-requests\/(\d+)/i,
];

export interface PullRequestRef {
  owner: string;
  repo: string;
  number: number;
}

export function parsePullRequestUrl(url: string): PullRequestRef | null {
  for (const pattern of PR_PATTERNS) {
    const match = pattern.exec(url.trim());
    if (match) {
      return { owner: match[1], repo: match[2], number: Number(match[3]) };
    }
  }
  return null;
}

export function isPullRequestUrl(url: string): boolean {
  return parsePullRequestUrl(url) !== null;
}

/** Short label such as "cadence#42" for a PR link. */
export function pullRequestLabel(url: string): string | null {
  const ref = parsePullRequestUrl(url);
  return ref ? `${ref.repo}#${ref.number}` : null;
}
