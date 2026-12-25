import type { Recipe } from './recipe'

const g = (group: string, id: string, title: string, code: string, about: string, extra: Partial<Recipe> = {}): Recipe => ({ id, title, group, code, about, ...extra })

export const GIT_RECIPES: Recipe[] = [
  g('Undo', 'undo-commit', 'Undo the last commit, keep the changes', 'git reset --soft HEAD~1', 'Your changes go back to being staged. Only do this if you have not pushed the commit.', { words: 'uncommit revert' }),
  g('Undo', 'undo-pushed', 'Undo a commit that was already pushed', 'git revert {commit}', 'Makes a new commit that reverses the old one, so nobody else’s history breaks.'),
  g('Undo', 'discard-file', 'Throw away changes to one file', 'git restore {file}', 'Puts the file back to how it was in the last commit.', { careful: 'Changes you have not committed to this file are lost.' }),
  g('Undo', 'discard-all', 'Throw away every change since the last commit', 'git restore --staged --worktree .', 'New files that Git does not track yet are left alone.', { careful: 'All changes you have not committed are lost.', words: 'reset hard' }),
  g('Undo', 'unstage', 'Unstage a file', 'git restore --staged {file}', 'The opposite of git add. Your changes stay.', { words: 'remove from index' }),
  g('Undo', 'amend', 'Change the last commit message', 'git commit --amend -m "{message}"', 'Only do this before pushing.', { words: 'edit rename typo' }),
  g('Undo', 'amend-files', 'Add forgotten files to the last commit', 'git add {file}\ngit commit --amend --no-edit', 'Keeps the same message. Only do this before pushing.'),
  g('Undo', 'reflog', 'Find a commit or branch you lost', 'git reflog\ngit branch {branch} {commit}', 'The first command lists everywhere you have been. The second brings one back as a branch.', { words: 'recover deleted restore' }),
  g('Undo', 'clean', 'Delete files Git does not track', 'git clean -nd\ngit clean -fd', 'The first command only lists what would go. Check it before you run the second.', { careful: 'Deleted files can’t be recovered with Git.', words: 'untracked' }),
  g('Undo', 'abort', 'Stop a merge or rebase that went wrong', 'git merge --abort\n# or\ngit rebase --abort', 'Takes you back to where you were before it started.', { words: 'conflict cancel' }),

  g('Branches', 'new-branch', 'Start a new branch', 'git switch -c {branch}', 'Starts from where you are now, and brings your uncommitted changes along.', { words: 'create checkout -b' }),
  g('Branches', 'move-commits', 'Move the last commit to a new branch', 'git branch {branch}\ngit reset --keep HEAD~1\ngit switch {branch}', 'For when you committed to the wrong branch and have not pushed.', { words: 'wrong branch main' }),
  g('Branches', 'cherry', 'Copy one commit from another branch', 'git cherry-pick {commit}', 'Applies that commit on top of the branch you are on.'),
  g('Branches', 'rename', 'Rename the branch you are on', 'git branch -m {branch}', 'If the old name was pushed, push the new one and delete the old one from the remote.'),
  g('Branches', 'delete', 'Delete a branch here and on the remote', 'git branch -d {branch}\ngit push origin --delete {branch}', 'The first command refuses if the branch has work that is not merged.', { careful: 'The remote branch is deleted for everyone.' }),
  g('Branches', 'gone', 'Forget remote branches that were deleted', 'git fetch --prune', 'Clears old origin/… names from your list. Your local branches stay.', { words: 'stale cleanup' }),
  g('Branches', 'merged', 'List branches that are already merged', 'git branch --merged {main}', 'These are usually safe to delete.'),
  g('Branches', 'track', 'Push a new branch for the first time', 'git push -u origin HEAD', 'After this, plain git push and git pull work.', { words: 'upstream set' }),

  g('Stay up to date', 'rebase', 'Bring your branch up to date with main', 'git fetch origin\ngit rebase origin/{main}', 'Replays your commits on top of the latest main. If you pushed them before, you then need a safe force push.', { words: 'sync update merge' }),
  g('Stay up to date', 'merge-main', 'Bring in main without changing your commits', 'git fetch origin\ngit merge origin/{main}', 'Safer when other people use your branch too.'),
  g('Stay up to date', 'force', 'Force push safely', 'git push --force-with-lease origin HEAD', 'Refuses if someone else has pushed since you last fetched.', { careful: 'This replaces the branch on the remote. Don’t use it on a shared branch.' }),
  g('Stay up to date', 'match-remote', 'Make my branch exactly match the remote', 'git fetch origin\ngit reset --hard origin/{branch}', 'For when your local copy is a mess and the remote is right.', { careful: 'Local commits and changes on this branch are lost.' }),
  g('Stay up to date', 'squash', 'Combine my commits into one', 'git reset --soft $(git merge-base HEAD origin/{main})\ngit commit -m "{message}"', 'Turns everything since you left main into a single commit.', { words: 'squash rebase interactive' }),

  g('Put work aside', 'stash', 'Put changes aside for later', 'git stash push -u -m "{message}"', 'Includes new files. Your folder goes back to the last commit.', { words: 'save wip' }),
  g('Put work aside', 'stash-pop', 'Get stashed changes back', 'git stash list\ngit stash pop', 'Brings back the newest one. For another, add its name, such as stash@{2}.'),
  g('Put work aside', 'worktree', 'Work on two branches at once', 'git worktree add ../{branch} {branch}', 'Opens the branch in its own folder, so you don’t need to stash.'),

  g('Find things', 'who', 'See who last changed each line', 'git blame -w -C {file}', 'Ignores spacing changes and follows moved code.', { words: 'author' }),
  g('Find things', 'pickaxe', 'Find when some code was added or removed', 'git log -S "{text}" --oneline --patch', 'Searches every commit for a change in how often the text appears.', { words: 'search history deleted' }),
  g('Find things', 'file-history', 'See the history of one file', 'git log --follow --patch -- {file}', 'Keeps going if the file was renamed.'),
  g('Find things', 'bisect', 'Find the commit that broke something', 'git bisect start\ngit bisect bad\ngit bisect good {commit}\n# test, then answer each time with:\ngit bisect good   # or: git bisect bad\ngit bisect reset', 'Git picks commits half way between, so 1,000 commits take about 10 tests.', { words: 'regression bug' }),
  g('Find things', 'graph', 'See branches as a graph', 'git log --graph --oneline --decorate --all', 'Press Q to leave.', { words: 'tree history' }),
  g('Find things', 'compare', 'See what my branch changes', 'git diff origin/{main}...HEAD', 'The three dots show only your side, as a pull request does.', { words: 'pr review' }),
  g('Find things', 'old-file', 'Get a file as it was in an old commit', 'git restore --source {commit} -- {file}', 'Replaces the file in your folder with the old version.', { careful: 'Changes you have not committed to this file are lost.' }),

  g('Fix a repository', 'untrack', 'Stop tracking a file but keep it', 'git rm --cached {file}\necho "{file}" >> .gitignore', 'For files such as .env that were committed by mistake. They are still in the history, so change any passwords.', { words: 'gitignore remove ignored' }),
  g('Fix a repository', 'big', 'Find the biggest files in the history', "git rev-list --objects --all | git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize) %(rest)' | grep '^blob' | sort -k3 -n -r | head -20", 'The third column is the size in bytes.', { words: 'large size slow clone' }),
  g('Fix a repository', 'author', 'Fix the author of the last commit', 'git commit --amend --no-edit --author="{author}"', 'Write it as Name <email>. Only do this before pushing.'),
  g('Fix a repository', 'line-endings', 'Fix line endings in every file', 'git add --renormalize .\ngit commit -m "Normalise line endings"', 'Set the rules in .gitattributes first, for example: * text=auto', { words: 'crlf windows' }),
  g('Fix a repository', 'tag', 'Tag a release', 'git tag -a {tag} -m "{message}"\ngit push origin {tag}', 'Tags are not pushed with normal commits.', { words: 'version release' }),
]
