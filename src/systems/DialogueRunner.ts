import { DIALOGUE_GRAPHS, getDialogueGraphForNpc } from '../data/dialogues';
import { getNpcDefById } from '../data/npcs';
import { QUEST_MAP } from '../data/quests';
import type { GameStateStore } from '../state/GameState';
import {
  ALL_RECIPE_IDS,
  type DialogueAction,
  type DialogueGraph,
  type DialogueNode,
  type DialogueViewState,
  type NpcId,
  type QuestId,
  type RecipeId,
} from '../types';
import { BEACON_POSITION } from '../world/TerrainHeight';
import { giveRemedyToNpc, shareDishWithNpc } from './LifestyleSystems';
import type { QuestSystem } from './QuestSystem';

const QUEST_COIN_REWARDS: Partial<Record<QuestId, number>> = {
  q_tea: 40,
  q_wharf: 50,
  q_bell: 45,
  q_painter: 55,
  q_herbs: 50,
  q_market: 60,
  q_blossom: 50,
  q_conquer: 150,
  q_courier_letter: 120,
  q_mieu_co: 70,
  q_cho_noi: 85,
  q_tho_co_cham: 95,
};

// ---------------------------------------------------------------------------
// Safe whitelisted expression evaluator (ZERO eval() / Function())
// Supports: ==, !=, <, <=, >, >=, &&, ||, !, (), true/false, numbers,
// single/double-quoted strings, and variable identifiers.
// ---------------------------------------------------------------------------

type Token =
  | { type: 'ident'; value: string }
  | { type: 'string'; value: string }
  | { type: 'number'; value: number }
  | { type: 'bool'; value: boolean }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = expr.length;

  while (i < len) {
    const ch = expr[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if (ch === '<' || ch === '>' || ch === '!') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      let str = '';
      while (i < len && expr[i] !== quote) {
        if (expr[i] === '\\' && i + 1 < len) {
          i++;
        }
        str += expr[i];
        i++;
      }
      if (i >= len || expr[i] !== quote) {
        throw new Error(`Unterminated string literal in expression: ${expr}`);
      }
      i++;
      tokens.push({ type: 'string', value: str });
      continue;
    }
    const prev = tokens[tokens.length - 1];
    const allowNeg =
      ch === '-' &&
      i + 1 < len &&
      expr[i + 1] >= '0' &&
      expr[i + 1] <= '9' &&
      (!prev || prev.type === 'op' || prev.type === 'lparen');
    if (allowNeg || (ch >= '0' && ch <= '9')) {
      const start = i;
      if (ch === '-') i++;
      while (i < len && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) {
        i++;
      }
      const num = Number(expr.slice(start, i));
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid number in expression: ${expr.slice(start, i)}`);
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }
    if (
      (ch >= 'a' && ch <= 'z') ||
      (ch >= 'A' && ch <= 'Z') ||
      ch === '_'
    ) {
      const start = i;
      while (
        i < len &&
        ((expr[i] >= 'a' && expr[i] <= 'z') ||
          (expr[i] >= 'A' && expr[i] <= 'Z') ||
          (expr[i] >= '0' && expr[i] <= '9') ||
          expr[i] === '_')
      ) {
        i++;
      }
      const word = expr.slice(start, i);
      if (word === 'true') {
        tokens.push({ type: 'bool', value: true });
      } else if (word === 'false') {
        tokens.push({ type: 'bool', value: false });
      } else {
        tokens.push({ type: 'ident', value: word });
      }
      continue;
    }

    throw new Error(`Unexpected character '${ch}' in expression: ${expr}`);
  }

  return tokens;
}

type EvalValue = string | number | boolean | undefined;

export function evaluateConditionExpression(
  expr: string,
  vars: Record<string, string | number | boolean>,
): boolean {
  const trimmed = expr.trim();
  if (trimmed === '') return true;
  const tokens = tokenize(trimmed);
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  const parsePrimary = (): EvalValue => {
    const t = peek();
    if (!t) throw new Error(`Unexpected end of expression: ${expr}`);
    if (t.type === 'lparen') {
      consume();
      const val = parseOr();
      const next = consume();
      if (!next || next.type !== 'rparen') {
        throw new Error(`Expected ')' in expression: ${expr}`);
      }
      return val;
    }
    if (t.type === 'string' || t.type === 'number' || t.type === 'bool') {
      consume();
      return t.value;
    }
    if (t.type === 'ident') {
      consume();
      return vars[t.value];
    }
    throw new Error(`Unexpected token in expression: ${expr}`);
  };

  const parseUnary = (): EvalValue => {
    const t = peek();
    if (t && t.type === 'op' && t.value === '!') {
      consume();
      return !Boolean(parseUnary());
    }
    return parsePrimary();
  };

  const parseComparison = (): EvalValue => {
    let left = parseUnary();
    while (true) {
      const t = peek();
      if (
        t &&
        t.type === 'op' &&
        (t.value === '==' ||
          t.value === '!=' ||
          t.value === '<' ||
          t.value === '<=' ||
          t.value === '>' ||
          t.value === '>=')
      ) {
        consume();
        const right = parseUnary();
        switch (t.value) {
          case '==':
            left = left === right;
            break;
          case '!=':
            left = left !== right;
            break;
          case '<':
            left = typeof left === 'number' && typeof right === 'number' && left < right;
            break;
          case '<=':
            left = typeof left === 'number' && typeof right === 'number' && left <= right;
            break;
          case '>':
            left = typeof left === 'number' && typeof right === 'number' && left > right;
            break;
          case '>=':
            left = typeof left === 'number' && typeof right === 'number' && left >= right;
            break;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseAnd = (): EvalValue => {
    let left = parseComparison();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && t.value === '&&') {
        consume();
        const right = parseComparison();
        left = Boolean(left) && Boolean(right);
      } else {
        break;
      }
    }
    return left;
  };

  const parseOr = (): EvalValue => {
    let left = parseAnd();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && t.value === '||') {
        consume();
        const right = parseAnd();
        left = Boolean(left) || Boolean(right);
      } else {
        break;
      }
    }
    return left;
  };

  const result = parseOr();
  if (pos < tokens.length) {
    throw new Error(`Trailing tokens in expression: ${expr}`);
  }
  return Boolean(result);
}

// ---------------------------------------------------------------------------
// Graph validator (static correctness check for CI / tests)
// ---------------------------------------------------------------------------

export interface DialogueValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateDialogueGraphs(
  graphs: Record<string, DialogueGraph>,
): DialogueValidationResult {
  const errors: string[] = [];

  for (const [graphKey, graph] of Object.entries(graphs)) {
    const nodeIds = Object.keys(graph.nodes);
    if (nodeIds.length === 0) {
      errors.push(`[${graphKey}] Graph has no nodes.`);
      continue;
    }

    if (typeof graph.entryNodeId === 'string' && !graph.nodes[graph.entryNodeId]) {
      errors.push(
        `[${graphKey}] entryNodeId '${graph.entryNodeId}' does not exist in nodes.`,
      );
    }

    const referenced = new Set<string>();
    if (typeof graph.entryNodeId === 'string') {
      referenced.add(graph.entryNodeId);
    }

    for (const [nodeId, node] of Object.entries(graph.nodes)) {
      if (node.id !== nodeId) {
        errors.push(`[${graphKey}.${nodeId}] node.id '${node.id}' mismatches map key.`);
      }
      if (!node.textVi || node.textVi.trim().length === 0) {
        errors.push(`[${graphKey}.${nodeId}] Empty textVi.`);
      }
      if (!node.choices || node.choices.length === 0) {
        errors.push(`[${graphKey}.${nodeId}] Dead-end node with no choices.`);
        continue;
      }

      const seenChoiceIds = new Set<string>();
      for (const choice of node.choices) {
        if (seenChoiceIds.has(choice.id)) {
          errors.push(`[${graphKey}.${nodeId}] Duplicate choice id '${choice.id}'.`);
        }
        seenChoiceIds.add(choice.id);

        if (!choice.textVi || choice.textVi.trim().length === 0) {
          errors.push(`[${graphKey}.${nodeId}.${choice.id}] Empty choice textVi.`);
        }
        if (choice.nextNodeId !== null) {
          if (!graph.nodes[choice.nextNodeId]) {
            errors.push(
              `[${graphKey}.${nodeId}.${choice.id}] Missing target node '${choice.nextNodeId}'.`,
            );
          } else {
            referenced.add(choice.nextNodeId);
          }
        }
        if (choice.onSelectAction) {
          const act = choice.onSelectAction;
          if (
            (act.type === 'start_quest' || act.type === 'complete_quest') &&
            !QUEST_MAP[act.questId]
          ) {
            errors.push(
              `[${graphKey}.${nodeId}.${choice.id}] Unknown questId '${act.questId}'.`,
            );
          }
        }
      }
    }

    if (typeof graph.entryNodeId === 'string' && graph.nodes[graph.entryNodeId]) {
      const visited = new Set<string>();
      const queue: string[] = [graph.entryNodeId];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (visited.has(cur)) continue;
        visited.add(cur);
        const node = graph.nodes[cur];
        if (!node) continue;
        for (const ch of node.choices) {
          if (ch.nextNodeId !== null && graph.nodes[ch.nextNodeId] && !visited.has(ch.nextNodeId)) {
            queue.push(ch.nextNodeId);
          }
        }
      }
      for (const nid of nodeIds) {
        if (!visited.has(nid)) {
          errors.push(`[${graphKey}.${nid}] Unreachable from entryNodeId '${graph.entryNodeId}'.`);
        }
      }
    } else {
      void referenced;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

// ---------------------------------------------------------------------------
// Data-driven DialogueRunner (zero Three.js imports)
// ---------------------------------------------------------------------------

export class DialogueRunner {
  private readonly store: GameStateStore;
  private readonly questSystem: QuestSystem;
  private readonly graphs: Record<NpcId, DialogueGraph>;

  private currentGraph: DialogueGraph | null = null;
  private currentNode: DialogueNode | null = null;
  private currentView: DialogueViewState | null = null;
  private currentFilteredChoices: DialogueNode['choices'] = [];

  constructor(
    store: GameStateStore,
    questSystem: QuestSystem,
    graphs: Record<NpcId, DialogueGraph> = DIALOGUE_GRAPHS,
  ) {
    this.store = store;
    this.questSystem = questSystem;
    this.graphs = graphs;
  }

  start(npcId: NpcId, speakerFallbackName?: string): DialogueViewState | null {
    const graph = this.graphs[npcId] ?? getDialogueGraphForNpc(npcId);
    if (!graph) return null;

    this.questSystem.syncAllFromState();
    const snapshot = this.store.getSnapshot();
    const entryId =
      typeof graph.entryNodeId === 'function'
        ? graph.entryNodeId(snapshot.dialogueVars, snapshot)
        : graph.entryNodeId;

    const node = graph.nodes[entryId] ?? graph.nodes[Object.keys(graph.nodes)[0]];
    if (!node) return null;

    this.currentGraph = graph;
    this.currentNode = node;
    this.store.getEventBus().emit('audio:cue', { cue: 'npc_greet' });

    this.questSystem.notifyNpcTalked(npcId);

    const view = this.buildViewState(graph, node, speakerFallbackName);
    this.currentView = view;
    this.store.openDialogue(view);
    return view;
  }

  choose(choiceIndex: number): DialogueViewState | null {
    if (!this.currentGraph || !this.currentNode) return null;
    const choice = this.currentFilteredChoices[choiceIndex];
    if (!choice) return null;
    return this.executeChoice(choice);
  }

  chooseById(choiceId: string): DialogueViewState | null {
    if (!this.currentGraph || !this.currentNode) return null;
    const choice = this.currentFilteredChoices.find((c) => c.id === choiceId);
    if (!choice) return null;
    return this.executeChoice(choice);
  }

  advance(): DialogueViewState | null {
    if (!this.currentGraph || !this.currentNode) return null;
    if (this.currentFilteredChoices.length === 1) {
      return this.executeChoice(this.currentFilteredChoices[0]);
    }
    if (this.currentFilteredChoices.length === 0) {
      this.close();
      return null;
    }
    return this.currentView;
  }

  close(): void {
    this.currentGraph = null;
    this.currentNode = null;
    this.currentView = null;
    this.currentFilteredChoices = [];
    this.store.closeDialogue();
  }

  getViewState(): DialogueViewState | null {
    return this.currentView
      ? {
          ...this.currentView,
          choices: this.currentView.choices.map((c) => ({ ...c })),
        }
      : null;
  }

  isOpen(): boolean {
    return this.currentView !== null;
  }

  private findFirstOwnedDish(): RecipeId | null {
    for (const rId of ALL_RECIPE_IDS) {
      if (this.store.getDishCount(rId) > 0) return rId;
    }
    return null;
  }

  private executeChoice(choice: DialogueNode['choices'][number]): DialogueViewState | null {
    const graph = this.currentGraph;
    if (!graph) return null;

    let openedActivity = false;
    if (choice.onSelectAction) {
      openedActivity = this.dispatchAction(choice.onSelectAction, graph.npcId);
    }

    if (openedActivity || choice.nextNodeId === null) {
      if (!openedActivity) {
        this.close();
      } else {
        this.currentGraph = null;
        this.currentNode = null;
        this.currentView = null;
        this.currentFilteredChoices = [];
      }
      return null;
    }

    const nextNode = graph.nodes[choice.nextNodeId];
    if (!nextNode) {
      this.close();
      return null;
    }

    this.currentNode = nextNode;
    const view = this.buildViewState(graph, nextNode);
    this.currentView = view;
    this.store.updateDialogue(view);
    return view;
  }

  private dispatchAction(action: DialogueAction, npcId: NpcId): boolean {
    switch (action.type) {
      case 'start_quest':
        this.store.startQuest(action.questId);
        this.questSystem.syncAllFromState();
        return false;
      case 'complete_quest': {
        const didComplete = this.store.completeQuest(action.questId);
        if (didComplete) {
          const coins = QUEST_COIN_REWARDS[action.questId] ?? 0;
          if (coins > 0) {
            this.store.addCoins(coins, `quest_${action.questId}`);
          }
          if (action.questId === 'q_conquer' || action.questId === 'q_wharf') {
            this.store.releaseSkyLantern(
              action.questId === 'q_conquer'
                ? { ...BEACON_POSITION }
                : { ...this.store.getSnapshot().playerPos },
            );
          }
        }
        this.questSystem.syncAllFromState();
        return false;
      }
      case 'set_var':
        if (action.key === '__share_dish__') {
          const dish = this.findFirstOwnedDish();
          if (dish) {
            const npcName = getNpcDefById(npcId).nameVi;
            shareDishWithNpc(this.store, dish, npcName, npcId);
          }
          return false;
        }
        if (action.key === '__give_remedy__') {
          giveRemedyToNpc(this.store, npcId);
          return false;
        }
        this.store.setDialogueVar(action.key, action.value);
        if (action.key === 'chu_ba_gave_oil' && action.value === true) {
          this.questSystem.notifyNpcTalked('chu_ba');
        } else if (action.key === 'courier_inn_stamped' && action.value === true) {
          this.questSystem.notifyNpcTalked('ba_chu_tro');
        } else if (action.key === 'courier_delivered' && action.value === true) {
          this.questSystem.notifyNpcTalked('tram_truong');
        }
        this.questSystem.syncAllFromState();
        return false;
      case 'release_lantern': {
        const pos = this.store.getSnapshot().playerPos;
        this.store.releaseSkyLantern({ x: pos.x, y: pos.y + 1.8, z: pos.z });
        return false;
      }
      case 'rest_time':
        this.store.restToHour(action.targetHour);
        return false;
      case 'open_activity':
        this.store.openActivity(action.activity);
        return true;
      case 'give_coins':
        this.store.addCoins(action.amount, `dialogue_${npcId}`);
        return false;
      case 'unlock_vehicle':
        this.store.unlockVehicle(action.mode);
        return false;
      case 'none':
      default:
        return false;
    }
  }

  private buildViewState(
    graph: DialogueGraph,
    node: DialogueNode,
    speakerFallbackName?: string,
  ): DialogueViewState {
    const snapshot = this.store.getSnapshot();
    const vars = snapshot.dialogueVars;
    const npcDef = getNpcDefById(graph.npcId);

    const visibleChoices = node.choices.filter((choice) => {
      if (!choice.condition) return true;
      return choice.condition(vars, snapshot);
    });
    this.currentFilteredChoices = visibleChoices;

    return {
      npcId: graph.npcId,
      speakerNameVi: node.speakerNameVi || speakerFallbackName || npcDef.nameVi,
      speakerTitleVi: node.speakerTitleVi ?? npcDef.titleVi,
      nodeId: node.id,
      textVi: node.textVi,
      choices: visibleChoices.map((c) => ({
        id: c.id,
        textVi: c.textVi,
        nextNodeId: c.nextNodeId,
      })),
    };
  }
}
