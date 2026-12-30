// Run from agentic-flow with node --test tests/docs/readme-examples.node-test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../../', import.meta.url));

// Supply only the surrounding app's inputs. Import the actual method signatures
// so changes to required fields, option names and return types reach the examples.
const context = `
import { AttentionCoordinator, type AgentOutput } from './src/coordination/attention-coordinator.js';
import type { EnhancedAgentDBWrapper } from './src/core/agentdb-wrapper-enhanced.js';
import type { HybridReasoningBank } from './src/reasoningbank/HybridBackend.js';
import type { GraphContext } from './src/types/agentdb.js';

declare const wrapper: EnhancedAgentDBWrapper, agentDB: EnhancedAgentDBWrapper;
declare const reasoningBank: HybridReasoningBank, coordinator: AttentionCoordinator;
declare const attentionService: unknown, researchFindings: AgentOutput[];
declare const agentId: string, sessionId: string, generatedCode: string, redisImplementation: string;
declare const allTestsPassed: boolean;
declare function calculateCodeQuality(code: string): number;
declare function embeddingFor(id: string): Float32Array;
declare function buildCodeGraph(): GraphContext;
declare function buildCodeDependencyGraph(): GraphContext;
declare function buildKnowledgeGraph(): GraphContext;
declare const knowledgeGraph: GraphContext, pipelineGraph: GraphContext;
declare const allPaperEmbeddings: Float32Array[], documentEmbeddings: Float32Array[];
declare const citationLinks: [number, number][], documentRelations: [number, number][];
declare const citationCounts: number[], relevanceScores: number[];
declare const customerQueryEmbedding: Float32Array, userEmbedding: Float32Array;
declare const productKeys: Float32Array, productValues: Float32Array;
declare const electronicsEmbed: Float32Array, fashionEmbed: Float32Array, booksEmbed: Float32Array;
declare const queryEmbedding: Float32Array, paperEmbedding: Float32Array;
declare const paperSectionKeys: Float32Array, paperSectionValues: Float32Array;
declare const statEmbed: Float32Array, mlEmbed: Float32Array, domainEmbed: Float32Array;
declare const searchQuery: Float32Array, taskEmbedding: Float32Array, researchQuery: Float32Array;
declare const Q: Float32Array, K: Float32Array, V: Float32Array;
declare const featureEmbedding: Float32Array, edgeCaseKeys: Float32Array, edgeCaseValues: Float32Array;
declare const embed1: Float32Array, embed2: Float32Array, embed3: Float32Array;
`;

function examples(text) {
  // Give each fragment its own scope and preserve README line numbers.
  const lines = text.split(/\r?\n/);
  const source = lines.map(() => '');
  const sections = ['Use Cases', 'Agent Self-Learning & Continuous Improvement'];
  const seen = new Set();
  let section;
  let inside = false;
  for (const [i, line] of lines.entries()) {
    if (!inside && line.startsWith('## ')) {
      section = sections.find(title => line.trimEnd().endsWith(title));
    }
    if (!section) continue;
    if (!inside && line.trim() === '```typescript') {
      source[i] = 'async function example' + i + '() {';
      inside = true;
      seen.add(section);
    } else if (inside && line.trim() === '```') {
      source[i] = '}';
      inside = false;
    } else if (inside) {
      source[i] = line;
    }
  }
  for (const title of sections) assert.ok(seen.has(title), 'No TypeScript examples under ' + title);
  assert.ok(!inside, 'Unclosed TypeScript block');
  return source.join('\n') + '\n' + context;
}

// Identical key and value inputs can hide a mix-up even when both type-check.
function checkAttentionInputs(file, doc) {
  const methods = new Set(['flashAttention', 'hyperbolicAttention', 'linearAttention']);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
        && methods.has(node.expression.name.text)) {
      const [, keys, values] = node.arguments;
      const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
      assert.notEqual(keys.getText(file), values.getText(file),
        doc + ':' + (line + 1) + ' Use distinct key and value inputs in the example');
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
}

for (const doc of ['README.md', '../README.md']) {
  test(doc + ' coordination and learning examples match the source types', () => {
    const code = examples(readFileSync(resolve(root, doc), 'utf8'));
    const options = {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      strict: true, skipLibCheck: true, noEmit: true,
    };
    // Type-check in memory. No README code runs and no native services start.
    const entry = resolve(root, 'readme-examples.ts');
    const host = ts.createCompilerHost(options);
    const load = host.getSourceFile;
    host.getSourceFile = (file, version, ...rest) => resolve(file) === entry
      ? ts.createSourceFile(file, code, version, true)
      : load(file, version, ...rest);
    const program = ts.createProgram([entry], options, host);
    const file = program.getSourceFile(entry);
    assert.ok(file);
    const errors = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)];
    const messages = errors.map(error => {
      const { line } = file.getLineAndCharacterOfPosition(error.start ?? 0);
      return doc + ':' + (line + 1) + ' ' + ts.flattenDiagnosticMessageText(error.messageText, '\n');
    });
    assert.equal(errors.length, 0, messages.join('\n'));
    checkAttentionInputs(file, doc);
  });
}
