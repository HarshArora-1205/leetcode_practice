# LeetCode Practice (`SharmaG88.leetcode-practice`)

Custom **Antigravity IDE** & **VS Code** extension for solving LeetCode problems, browsing past & upcoming contests, running C++ examples locally, and submitting directly to LeetCode.

> Customized under the MIT License from upstream `nikkyamresh.leetcode-practice` (`v0.14.0`). Not affiliated with LeetCode.

## Custom Features

- **Visible Sidebar Activity Bar Icon:** Uses a dedicated Activity Bar view container (`leetcode-practice-container`) so Problems, Study Plans, Contests, QOTD, and Companies stay visible alongside Antigravity's sidebar.
- **Full Contests Archive (`2016`–`2026`):** Loads paginated contest history (`30` per page across `735` contests) directly inside the **Contests** sidebar view.
- **Custom C++ Starter & Sample Runner:** Generates C++ files with `#include <bits/stdc++.h>`, `using namespace std;`, `class Solution { ... };`, and a configurable `int main()` (`while (t--)` competitive-programming harness), while **Run Examples** compiles and runs inline sample assertions cleanly.
- **Strict `class Solution` LeetCode Submit:** Submits solutions directly to `leetcode.com` by extracting only `class Solution { ... };` (stripping `#include` headers, `using namespace std;`, and `int main()`), with automatic **Sign In to LeetCode** (`LEETCODE_SESSION` / `csrftoken`) support.

## Install on Any Device

### Windows (PowerShell)
```powershell
git clone https://github.com/SharmaG88/leetcode-practice.git
cd leetcode-practice
.\install.ps1
```

### macOS / Linux
```bash
git clone https://github.com/SharmaG88/leetcode-practice.git
cd leetcode-practice
chmod +x install.sh && ./install.sh
```

Or install `leetcode-practice-0.14.1.vsix` directly via **Extensions -> `...` -> Install from VSIX...**.

## Rebuild `.vsix` (Windows)
```powershell
.\scripts\build-vsix.ps1
```
