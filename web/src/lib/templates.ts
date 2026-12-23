import type { UGIRv2 } from './ugir';

export interface GameTemplate {
  key: string;
  badge: string;
  subtitle: string;
  ugir: UGIRv2;
}

export const GOLDEN_TEMPLATES: GameTemplate[] = [
  {
    key: 'prisoners-dilemma',
    badge: 'Normal · 2×2',
    subtitle: 'Classic strictly dominated cooperation dilemma',
    ugir: {
      ugir_version: '2.0',
      id: 'tpl-prisoners-dilemma',
      title: "Prisoner's Dilemma",
      description: 'Two suspects independently choose Cooperate or Defect. Defect strictly dominates Cooperate, yielding a Pareto-inefficient Nash equilibrium.',
      paradigm: 'NORMAL',
      players: ['Player 1', 'Player 2'],
      normal: {
        actions: [
          ['Cooperate', 'Defect'],
          ['Cooperate', 'Defect'],
        ],
        matrix: [
          [['3', '3'], ['0', '5']],
          [['5', '0'], ['1', '1']],
        ],
        is_zero_sum: false,
      },
      repeated: {
        subtype: 'STAGE_GAME',
        discount_factor: '9/10',
        horizon: 'INFINITE',
        strategy_profile: 'GRIM_TRIGGER',
        coop_action_indices: [0, 0],
        punish_action_indices: [1, 1],
      },
    },
  },
  {
    key: 'tf01-battle-of-sexes',
    badge: 'TF-01 · Exact 2×2',
    subtitle: '2 pure NE + exact mixed (1/3, 2/3) & (2/3, 1/3)',
    ugir: {
      ugir_version: '2.0',
      id: 'tpl-tf01-bos',
      title: 'TF-01: Battle of the Sexes',
      description: 'Canonical coordination game with two pure Nash equilibria (Opera, Opera) and (Football, Football), plus an exact mixed equilibrium P1=(1/3, 2/3), P2=(2/3, 1/3).',
      paradigm: 'NORMAL',
      players: ['P1', 'P2'],
      normal: {
        actions: [
          ['Opera', 'Football'],
          ['Opera', 'Football'],
        ],
        matrix: [
          [['1', '2'], ['0', '0']],
          [['0', '0'], ['2', '1']],
        ],
        is_zero_sum: false,
      },
    },
  },
  {
    key: 'tf02-zerosum-2x3',
    badge: 'TF-02 · Zero-Sum LP',
    subtitle: 'v = 8/5, X* = (3/5, 2/5), Y* = (4/5, 0, 1/5)',
    ugir: {
      ugir_version: '2.0',
      id: 'tpl-tf02-zerosum',
      title: 'TF-02: Zero-Sum 2×3 Rectangular Game',
      description: 'Two-player constant/zero-sum game solved via HiGHS WASM LP with exact rational recovery and independent Saddle-Point verification.',
      paradigm: 'NORMAL',
      players: ['Row (Max)', 'Col (Min)'],
      normal: {
        actions: [
          ['R1', 'R2'],
          ['C1', 'C2', 'C3'],
        ],
        matrix: [
          [['2', '-2'], ['3', '-3'], ['0', '0']],
          [['1', '-1'], ['2', '-2'], ['4', '-4']],
        ],
        is_zero_sum: true,
      },
    },
  },
  {
    key: 'tf03-msft-google-spe',
    badge: 'TF-03 · Kuhn Tree SPE',
    subtitle: 'Unique SPE {A, AJ}; flags {J, JJ} as incredible threat',
    ugir: {
      ugir_version: '2.0',
      id: 'tpl-tf03-spe',
      title: 'TF-03: Microsoft–Google Browser Game',
      description: 'Sequential browser-platform standard game. Normal form admits 3 pure NE ({A,AA}, {A,AJ}, {J,JJ}), while Backward Induction isolates {A,AJ} as the unique Subgame Perfect Equilibrium.',
      paradigm: 'EXTENSIVE',
      players: ['Microsoft', 'Google'],
      extensive: {
        root_id: 'n0',
        nodes: [
          {
            id: 'n0',
            type: 'DECISION',
            player_id: 'Microsoft',
            info_set_id: 'I_M',
            label: 'Microsoft Move',
            position: { x: 320, y: 40 },
            edges: [
              { action: 'A', to: 'n1' },
              { action: 'J', to: 'n2' },
            ],
          },
          {
            id: 'n1',
            type: 'DECISION',
            player_id: 'Google',
            info_set_id: 'I_G1',
            label: 'Google after A',
            position: { x: 140, y: 190 },
            edges: [
              { action: 'A', to: 't_AA' },
              { action: 'J', to: 't_AJ' },
            ],
          },
          {
            id: 'n2',
            type: 'DECISION',
            player_id: 'Google',
            info_set_id: 'I_G2',
            label: 'Google after J',
            position: { x: 500, y: 190 },
            edges: [
              { action: 'A', to: 't_JA' },
              { action: 'J', to: 't_JJ' },
            ],
          },
          {
            id: 't_AA',
            type: 'TERMINAL',
            label: '(A, A)',
            position: { x: 40, y: 340 },
            payoffs: { Microsoft: '3', Google: '2' },
          },
          {
            id: 't_AJ',
            type: 'TERMINAL',
            label: '(A, J)',
            position: { x: 220, y: 340 },
            payoffs: { Microsoft: '0', Google: '0' },
          },
          {
            id: 't_JA',
            type: 'TERMINAL',
            label: '(J, A)',
            position: { x: 420, y: 340 },
            payoffs: { Microsoft: '0', Google: '0' },
          },
          {
            id: 't_JJ',
            type: 'TERMINAL',
            label: '(J, J)',
            position: { x: 600, y: 340 },
            payoffs: { Microsoft: '2', Google: '3' },
          },
        ],
        info_sets: [
          { id: 'I_M', player_id: 'Microsoft', node_ids: ['n0'], actions: ['A', 'J'], label: 'I_M' },
          { id: 'I_G1', player_id: 'Google', node_ids: ['n1'], actions: ['A', 'J'], label: 'I_G(A)' },
          { id: 'I_G2', player_id: 'Google', node_ids: ['n2'], actions: ['A', 'J'], label: 'I_G(J)' },
        ],
      },
    },
  },
  {
    key: 'tf04-cournot-repeated',
    badge: 'TF-04 · Repeated',
    subtitle: 'Grim Trigger Folk Theorem threshold delta ≥ 9/17',
    ugir: {
      ugir_version: '2.0',
      id: 'tpl-tf04-cournot',
      title: 'TF-04: Repeated Cournot Duopoly',
      description: 'Linear inverse demand P(Q) = 12 - Q, marginal cost c = 0. Collusive monopoly split is sustainable under Grim Trigger iff delta >= 9/17.',
      paradigm: 'REPEATED',
      players: ['Firm 1', 'Firm 2'],
      repeated: {
        subtype: 'COURNOT_DUOPOLY',
        discount_factor: '3/5',
        horizon: 'INFINITE',
        strategy_profile: 'GRIM_TRIGGER',
        cournot: {
          demand_intercept_a: '12',
          marginal_cost_c: '0',
          num_firms: 2,
        },
      },
    },
  },
  {
    key: 'tf05-first-price-auction',
    badge: 'TF-05 · Bayesian',
    subtitle: 'Symmetric U[0,1] FPA optimal bid b(v) = v/2',
    ugir: {
      ugir_version: '2.0',
      id: 'tpl-tf05-auction',
      title: 'TF-05: First-Price Symmetric Auction',
      description: 'Two risk-neutral bidders draw independent private valuations v_i ~ U[0,1]. Symbolic BNE derivation yields b(v) = v/2.',
      paradigm: 'BAYESIAN',
      players: ['Bidder 1', 'Bidder 2'],
      bayesian: {
        subtype: 'FIRST_PRICE_AUCTION',
        auction: {
          num_bidders: 2,
          value_min: '0',
          value_max: '1',
          k_weight: '1/2',
          distribution: 'UNIFORM',
        },
      },
    },
  },
  {
    key: 'tf06-glove-market',
    badge: 'TF-06 · Cooperative',
    subtitle: 'Core = {(1,0,0)}, Shapley = (2/3, 1/6, 1/6)',
    ugir: {
      ugir_version: '2.0',
      id: 'tpl-tf06-glove',
      title: 'TF-06: Glove Market (1 Left, 2 Right)',
      description: 'Classic TU cooperative market where L1 holds one left glove and R1, R2 each hold a right glove. A pair yields value 1.',
      paradigm: 'COOPERATIVE',
      players: ['L1', 'R1', 'R2'],
      cooperative: {
        subtype: 'TU_GAME',
        characteristic_fn: {
          '': '0',
          L1: '0',
          R1: '0',
          R2: '0',
          'L1,R1': '1',
          'L1,R2': '1',
          'R1,R2': '0',
          'L1,R1,R2': '1',
        },
      },
    },
  },
  {
    key: 'tf07-hawk-dove-abm',
    badge: 'TF-07 · Evolutionary ABM',
    subtitle: 'V=2, C=4 → unique ESS p*(Hawk) = V/C = 1/2',
    ugir: {
      ugir_version: '2.0',
      id: 'tpl-tf07-hawkdove',
      title: 'TF-07: Hawk–Dove Evolutionary Game',
      description: 'Symmetric contest with resource value V=2 and conflict cost C=4. Evolutionary ABM and Replicator ODE converge to ESS p*(Hawk)=1/2.',
      paradigm: 'CONTINUOUS',
      players: ['Row', 'Column'],
      normal: {
        actions: [
          ['Hawk', 'Dove'],
          ['Hawk', 'Dove'],
        ],
        matrix: [
          [['-1', '-1'], ['2', '0']],
          [['0', '2'], ['1', '1']],
        ],
        is_zero_sum: false,
      },
      continuous: {
        subtype: 'EVOLUTIONARY_ABM',
        abm_defaults: {
          N: 200,
          G: 300,
          K: 5,
          mu: '1/100',
          rho: '1/5',
          topology: 'RANDOM',
        },
      },
    },
  },
];
