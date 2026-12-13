// Scores one context file against the budget in a config, from code instead of the CLI.
import { analyzeFile, estimateTokens, findSimilarFiles, loadConfig } from "agent-context-budget";

export function scoreFile(configPath: string, content: string) {
  const config = loadConfig(configPath);

  const tokens = estimateTokens(content);
  const result = analyzeFile(content, { threshold: config.root.threshold });

  return { tokens, health: result.health, threshold: result.threshold };
}

export function similarPairs(files: Array<{ path: string; content: string }>) {
  return findSimilarFiles(files);
}
