"use strict";
/** A problem as the extension keeps it, and a solution file for it as "Solve" would create it. */

const TWO_SUM = {
  id: "1",
  questionFrontendId: "1",
  title: "Two Sum",
  titleSlug: "two-sum",
  difficulty: "Easy",
  content:
    "<p>Made-up statement.</p>" +
    "<pre><strong>Input:</strong> nums = [2,7,11,15], target = 9\n<strong>Output:</strong> [0,1]\n<strong>Explanation:</strong> 2 + 7.</pre>" +
    "<pre><strong>Input:</strong> nums = [3,2,4], target = 6\n<strong>Output:</strong> [1,2]</pre>",
  sampleTestCase: "[2,7,11,15]\n9",
  exampleTestCases: ["[2,7,11,15]\n9\n[3,2,4]\n6"], // one element can hold several lines, as in the real data
  codeSnippets: {},
  topicTags: []
};

const SOLUTION = `// https://leetcode.com/problems/two-sum/
#include <bits/stdc++.h>
using namespace std;

class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        for (int i = 0; i < (int)nums.size(); i++)
            for (int j = i + 1; j < (int)nums.size(); j++)
                if (nums[i] + nums[j] == target) return {i, j};
        return {};
    }
};

int main() {
    return 0;
}
`;

module.exports = { TWO_SUM, SOLUTION };
