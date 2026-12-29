# Code signing policy

**Status** Proposed. No Essaynauts release is signed yet. The project plans to apply to the [SignPath Foundation](https://signpath.org/), which signs open-source software for free. This page is the policy it asks projects to publish. The project will follow it from the first signed release.

Once accepted, releases will carry this notice:

> Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

Windows will then name SignPath Foundation as the publisher.

## What is signed

Only the Windows files this project builds from its [public source](https://github.com/symonr9/essaynauts): the Essaynauts program, its uninstaller and the installer. The project's own code is under the [MIT License](../LICENSE). [Inno Setup](https://jrsoftware.org/isinfo.php) makes the installer and uninstaller, so both contain parts of it.

The installer also carries components made by others, such as Node.js and Microsoft's WebView2 libraries. They keep any signatures they came with, and the project does not sign them as its own.

## Who does what

| Role | Who | What they do |
| --- | --- | --- |
| Author | Anyone | Propose a change in a pull request |
| Reviewer | [symonr9](https://github.com/symonr9) | Review changes from others and merge them |
| Approver | [symonr9](https://github.com/symonr9) | Start a release and approve its signing request |

Reviewers and approvers must use multi-factor authentication on GitHub and SignPath.

## How a release is signed

The [Release workflow](../.github/workflows/release.yml) does not sign yet. Signing and approval will be added to it before the first signed release:

1. The [full checks](decisions/0031-main-protection.md#when-the-checks-run) pass on the exact source to be released.
2. The approver starts the workflow from `main`. GitHub's own machines build the installer, then install and remove it once as a test. Nothing built on a personal computer is signed.
3. The approver checks the version and commit, then approves the request by hand. Each release needs its own approval.

The signing key stays with SignPath. It is never in this repository or in GitHub Actions.

## Privacy

Essaynauts has no analytics and no automatic update check. It contacts other services only for the features below:

| When you | It contacts | It sends |
| --- | --- | --- |
| Search for a book or its cover | Open Library, and the Internet Archive for pictures | Your search or the book you picked. Open Library also gets your contact email if you added one in Settings |
| Search for a show, movie or game | TVmaze, Wikidata and Wikipedia | Your search or the work you picked |
| Get details from the link of an article or talk | That website, and any site it redirects to or keeps its picture on | A request for the page and its picture |
| Turn on smart search | Hugging Face | A request for the search model |
| Use Claude or Ollama Cloud | Anthropic or Ollama | Your key and [what each feature needs](guide/Search-and-summaries.md#what-a-service-receives), such as your search and some saved passages |
| Open Settings while Ollama Cloud is your AI provider | Ollama | Your key, to list the models you can choose |

Each service also sees your internet address. Most requests name Essaynauts, some with its version, and Anthropic also receives your type of system and processor. You can turn off **Look up details online** in Settings, and smart search and AI are optional. Links and cover searches on the web open in your browser, where that site's own policy applies.

## Install and remove

The installer needs no administrator rights and changes only your own Windows account. You can remove Essaynauts under **Apps** in Windows Settings. Your library stays until you [delete it yourself](guide/Install-on-Windows.md#remove).

## Report a problem

If a file claims to be Essaynauts but looks wrong, or you think a signature was misused, follow the [security policy](../SECURITY.md).
