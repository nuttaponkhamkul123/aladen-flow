import { Component, inject, OnInit, signal, computed, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AutomationService } from '../../core/services/automation.service';
import { BoardService } from '../../core/services/board.service';
import { CmsService } from '../../core/services/cms.service';
import {
  AutomationFlow,
  FlowNode,
  FlowEdge,
  FlowNodeType,
  AutomationLog,
  AutomationExecutionResult,
  FlowTemplate
} from '../../core/models/automation.model';

@Component({
  selector: 'app-automation-flow',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './automation-flow.component.html',
  styleUrls: ['./automation-flow.component.css']
})
export class AutomationFlowComponent implements OnInit {
  automationService = inject(AutomationService);
  boardService = inject(BoardService);
  cmsService = inject(CmsService);

  // Canvas State
  // Modals & Panels
  selectedNode = signal<FlowNode | null>(null);
  selectedEdge = signal<FlowEdge | null>(null);
  showLogsDrawer = signal<boolean>(false);
  showTemplateModal = signal<boolean>(false);
  showTestModal = signal<boolean>(false);
  showCreateModal = signal<boolean>(false);
  showPaletteDrawer = signal<boolean>(false);
  saveSuccessToast = signal<string | null>(null);

  // New Flow Form State
  newFlowName = signal<string>('New Automation Flow');
  newFlowDescription = signal<string>('Workflow trigger and action rules');
  newFlowTrigger = signal<string>('checklist_completed');
  newFlowTemplate = signal<string>('checklist');

  // Dragging state
  draggingNodeId: string | null = null;
  dragOffset = { x: 0, y: 0 };
  isWireAnimating = signal<boolean>(false);

  // Connecting / Linking State
  connectingSourceNode = signal<FlowNode | null>(null);
  connectingMousePos = signal<{ x: number; y: number } | null>(null);
  hoveredTargetNode = signal<FlowNode | null>(null);
  targetSelectForNode = '';

  // Helpers
  availableColumns = ['Backlog', 'In Progress', 'Review', 'Done'];
  availablePriorities = ['low', 'medium', 'high', 'urgent'];

  // Blueprints catalog for left drawer
  blueprints = [
    // Triggers
    {
      category: 'trigger' as const,
      type: 'trigger' as FlowNodeType,
      title: 'Checklist 100% Done',
      subtitle: 'When all card checklist items are checked',
      badge: 'Trigger',
      config: { event: 'checklist_completed' }
    },
    {
      category: 'trigger' as const,
      type: 'trigger' as FlowNodeType,
      title: 'Card Created',
      subtitle: 'When a new card is added to board',
      badge: 'Trigger',
      config: { event: 'card_created' }
    },
    {
      category: 'trigger' as const,
      type: 'trigger' as FlowNodeType,
      title: 'Card Updated or Moved',
      subtitle: 'When card details or column change',
      badge: 'Trigger',
      config: { event: 'card_updated' }
    },
    {
      category: 'trigger' as const,
      type: 'trigger' as FlowNodeType,
      title: 'CMS Page Published',
      subtitle: 'When web page status becomes Published',
      badge: 'Trigger',
      config: { event: 'cms_page_published' }
    },
    // Conditions
    {
      category: 'condition' as const,
      type: 'condition' as FlowNodeType,
      title: 'Column Filter',
      subtitle: 'Verify if card is in a specific column',
      badge: 'Rule',
      config: { field: 'column_name', operator: 'not_equals', value: 'Done' }
    },
    {
      category: 'condition' as const,
      type: 'condition' as FlowNodeType,
      title: 'Priority Check',
      subtitle: 'Check if priority is urgent or high',
      badge: 'Rule',
      config: { field: 'priority', operator: 'equals', value: 'urgent' }
    },
    {
      category: 'condition' as const,
      type: 'condition' as FlowNodeType,
      title: 'Keyword Match',
      subtitle: 'Title or description contains text',
      badge: 'Rule',
      config: { field: 'title_or_desc', operator: 'contains', value: 'bug' }
    },
    {
      category: 'condition' as const,
      type: 'condition' as FlowNodeType,
      title: 'Label Filter',
      subtitle: 'Card contains a specific label tag',
      badge: 'Rule',
      config: { field: 'labels', operator: 'contains', value: 'urgent' }
    },
    // Actions
    {
      category: 'action' as const,
      type: 'action' as FlowNodeType,
      title: 'Move to Column',
      subtitle: 'Transition card to Done or Review',
      badge: 'Action',
      config: { action_type: 'move_card_column', target_column: 'Done', add_activity: 'Auto-moved by flow' }
    },
    {
      category: 'action' as const,
      type: 'action' as FlowNodeType,
      title: 'Set Card Priority',
      subtitle: 'Set priority level',
      badge: 'Action',
      config: { action_type: 'set_priority', priority: 'urgent', add_activity: 'Priority set by flow' }
    },
    {
      category: 'action' as const,
      type: 'action' as FlowNodeType,
      title: 'Attach Label',
      subtitle: 'Apply label tag (bug, qa, review)',
      badge: 'Action',
      config: { action_type: 'add_label', label_name: 'bug', label_color: '#ef4444' }
    },
    {
      category: 'action' as const,
      type: 'action' as FlowNodeType,
      title: 'Create Board QA Task',
      subtitle: 'Create verification card with checklist',
      badge: 'Action',
      config: { action_type: 'create_card', target_column: 'Review', title_prefix: 'Verify Live SEO: ', priority: 'high' }
    },
    {
      category: 'action' as const,
      type: 'action' as FlowNodeType,
      title: 'Publish CMS Page',
      subtitle: 'Publish latest draft page',
      badge: 'Action',
      config: { action_type: 'publish_cms_page' }
    },
    // AI
    {
      category: 'ai' as const,
      type: 'ai' as FlowNodeType,
      title: 'AI Auto-Triage',
      subtitle: 'Categorize priority and labels',
      badge: 'AI',
      config: { action_type: 'ai_triage', add_activity: 'AI categorized priority and labels' }
    },
    {
      category: 'ai' as const,
      type: 'ai' as FlowNodeType,
      title: 'AI Checklist Generator',
      subtitle: 'Generate 3 checklist items',
      badge: 'AI',
      config: { action_type: 'ai_generate_checklist' }
    }
  ];

  // Full Template Library
  templates: FlowTemplate[] = [
    {
      name: 'Auto-Move to Done on Checklist Completion',
      description: 'Moves card to the Done column when all checklist items are ticked.',
      trigger_type: 'checklist_completed',
      category: 'kanban',
      badge: 'Checklist',
      nodes: [
        {
          id: 't_node_1',
          type: 'trigger',
          title: 'Checklist Completed',
          subtitle: 'All items marked 100% complete',
          x: 60,
          y: 160,
          config: { event: 'checklist_completed' }
        },
        {
          id: 't_node_2',
          type: 'condition',
          title: 'Not in Done Column',
          subtitle: 'Card is not already in Done',
          x: 420,
          y: 160,
          config: { field: 'column_name', operator: 'not_equals', value: 'Done' }
        },
        {
          id: 't_node_3',
          type: 'action',
          title: 'Move Card to Done',
          subtitle: 'Move card and log activity',
          x: 780,
          y: 160,
          config: { action_type: 'move_card_column', target_column: 'Done', add_activity: 'Auto-moved to Done on checklist completion' }
        }
      ],
      edges: [
        { id: 't_e_1', source: 't_node_1', target: 't_node_2' },
        { id: 't_e_2', source: 't_node_2', target: 't_node_3' }
      ]
    },
    {
      name: 'Bug Escalation',
      description: 'Detects bug reports and sets priority to Urgent at top of Backlog.',
      trigger_type: 'card_updated',
      category: 'kanban',
      badge: 'Triage',
      nodes: [
        {
          id: 'b_node_1',
          type: 'trigger',
          title: 'Card Created or Updated',
          subtitle: 'New card or updated details',
          x: 60,
          y: 160,
          config: { event: 'card_updated' }
        },
        {
          id: 'b_node_2',
          type: 'condition',
          title: 'Contains "bug"',
          subtitle: 'Checks title and description',
          x: 420,
          y: 160,
          config: { field: 'title_or_desc', operator: 'contains', value: 'bug' }
        },
        {
          id: 'b_node_3',
          type: 'action',
          title: 'Set Urgent Priority',
          subtitle: 'Escalate ticket priority',
          x: 780,
          y: 160,
          config: { action_type: 'set_priority', priority: 'urgent', add_activity: 'Priority set to Urgent via automation rule' }
        }
      ],
      edges: [
        { id: 'b_e_1', source: 'b_node_1', target: 'b_node_2' },
        { id: 'b_e_2', source: 'b_node_2', target: 'b_node_3' }
      ]
    },
    {
      name: 'AI Card Triage',
      description: 'Categorizes ticket priority and labels based on card text.',
      trigger_type: 'card_created',
      category: 'ai',
      badge: 'AI',
      nodes: [
        {
          id: 'ai_trig_1',
          type: 'trigger',
          title: 'New Card Created',
          subtitle: 'When card is added to any column',
          x: 60,
          y: 160,
          config: { event: 'card_created' }
        },
        {
          id: 'ai_cond_1',
          type: 'condition',
          title: 'Has Description',
          subtitle: 'Verify card has actionable text',
          x: 420,
          y: 160,
          config: { field: 'title_or_desc', operator: 'not_equals', value: '' }
        },
        {
          id: 'ai_act_1',
          type: 'ai',
          title: 'AI Auto-Triage',
          subtitle: 'Categorizes urgency & labels',
          x: 780,
          y: 160,
          config: { action_type: 'ai_triage', add_activity: 'AI categorized priority and labels' }
        }
      ],
      edges: [
        { id: 'ai_e_1', source: 'ai_trig_1', target: 'ai_cond_1' },
        { id: 'ai_e_2', source: 'ai_cond_1', target: 'ai_act_1' }
      ]
    },
    {
      name: 'Publishing Verification',
      description: 'Creates a QA verification card in the Review column when a CMS page is published.',
      trigger_type: 'cms_page_published',
      category: 'cross_platform',
      badge: 'CMS',
      nodes: [
        {
          id: 'c_node_1',
          type: 'trigger',
          title: 'CMS Page Published',
          subtitle: 'When page status becomes Published',
          x: 60,
          y: 160,
          config: { event: 'cms_page_published' }
        },
        {
          id: 'c_node_2',
          type: 'condition',
          title: 'Page Status is Published',
          subtitle: 'Verify live publication',
          x: 420,
          y: 160,
          config: { field: 'status', operator: 'equals', value: 'published' }
        },
        {
          id: 'c_node_3',
          type: 'action',
          title: 'Create Board QA Card',
          subtitle: 'Creates card in Review column',
          x: 780,
          y: 160,
          config: { action_type: 'create_card', target_column: 'Review', title_prefix: 'Verify Live SEO: ', priority: 'high' }
        }
      ],
      edges: [
        { id: 'c_e_1', source: 'c_node_1', target: 'c_node_2' },
        { id: 'c_e_2', source: 'c_node_2', target: 'c_node_3' }
      ]
    },
    {
      name: 'AI Subtask Suggestions',
      description: 'Generates 3 starter checklist items for newly created cards.',
      trigger_type: 'card_created',
      category: 'ai',
      badge: 'AI',
      nodes: [
        {
          id: 'ck_node_1',
          type: 'trigger',
          title: 'New Card Created',
          subtitle: 'When a new card is added',
          x: 60,
          y: 160,
          config: { event: 'card_created' }
        },
        {
          id: 'ck_node_2',
          type: 'condition',
          title: 'Checklist Empty',
          subtitle: 'Card has no checklist items yet',
          x: 420,
          y: 160,
          config: { field: 'checklist_pct', operator: 'equals', value: '0' }
        },
        {
          id: 'ck_node_3',
          type: 'ai',
          title: 'AI Checklist Generator',
          subtitle: 'Creates 3 subtasks',
          x: 780,
          y: 160,
          config: { action_type: 'ai_generate_checklist' }
        }
      ],
      edges: [
        { id: 'ck_e_1', source: 'ck_node_1', target: 'ck_node_2' },
        { id: 'ck_e_2', source: 'ck_node_2', target: 'ck_node_3' }
      ]
    }
  ];

  ngOnInit() {
    this.loadAutomations();
    this.loadRecentLogs();
  }

  loadAutomations(targetId?: number) {
    this.automationService.getAutomations(targetId).subscribe({
      next: (list) => {
        const flow = this.automationService.activeFlow();
        if (flow && flow.nodes.length > 0) {
          if (this.selectedNode() && !flow.nodes.some(n => n.id === this.selectedNode()?.id)) {
            this.selectedNode.set(null);
          }
        } else {
          this.selectedNode.set(null);
        }
      },
      error: (err) => console.error('Error loading automations:', err)
    });
  }

  loadRecentLogs() {
    this.automationService.getRecentLogs().subscribe({
      error: (err) => console.error('Error loading logs:', err)
    });
  }

  selectFlow(flow: AutomationFlow) {
    this.automationService.activeFlow.set(flow);
    this.selectedNode.set(null);
    this.selectedEdge.set(null);
    setTimeout(() => this.autoCenterIfNeeded(), 50);
  }

  centerFlow() {
    const flow = this.automationService.activeFlow();
    if (!flow || flow.nodes.length === 0) return;
    const canvas = document.getElementById('flowCanvas');
    if (!canvas) return;

    const canvasWidth = canvas.clientWidth;
    const canvasHeight = canvas.clientHeight;

    const minX = Math.min(...flow.nodes.map(n => n.x));
    const maxX = Math.max(...flow.nodes.map(n => n.x + 250));
    const minY = Math.min(...flow.nodes.map(n => n.y));
    const maxY = Math.max(...flow.nodes.map(n => n.y + 110));

    const flowWidth = maxX - minX;
    const flowHeight = maxY - minY;

    const targetX = Math.max(40, Math.round((canvasWidth - flowWidth) / 2));
    const targetY = Math.max(60, Math.round((canvasHeight - flowHeight) / 2));

    const deltaX = targetX - minX;
    const deltaY = targetY - minY;

    if (deltaX !== 0 || deltaY !== 0) {
      flow.nodes.forEach(n => {
        n.x = Math.max(20, Math.round(n.x + deltaX));
        n.y = Math.max(20, Math.round(n.y + deltaY));
      });
      const updatedFlow: AutomationFlow = {
        ...flow,
        nodes: [...flow.nodes]
      };
      this.automationService.activeFlow.set(updatedFlow);
      this.automationService.automations.update(list => list.map(f => f.id === updatedFlow.id ? updatedFlow : f));
      this.saveCurrentFlow();
      this.showToast('Flow centered on canvas');
    }
  }

  autoCenterIfNeeded() {
    const flow = this.automationService.activeFlow();
    if (!flow || flow.nodes.length === 0) return;
    const canvas = document.getElementById('flowCanvas');
    if (!canvas) return;

    const minX = Math.min(...flow.nodes.map(n => n.x));
    if (minX <= 80 && canvas.clientWidth > 800) {
      this.centerFlow();
    }
  }

  toggleActive(flow: AutomationFlow, event?: Event) {
    if (event) event.stopPropagation();
    this.automationService.toggleAutomation(flow.id).subscribe({
      next: () => {
        this.showToast(`Automation "${flow.name}" is now ${flow.is_active ? 'active' : 'paused'}`);
      }
    });
  }

  togglePalette() {
    this.showPaletteDrawer.set(!this.showPaletteDrawer());
  }

  openCreateFlowModal() {
    const nextNum = this.automationService.automations().length + 1;
    this.newFlowName.set(`Workflow #${nextNum}`);
    this.newFlowDescription.set('Workflow trigger and action rules');
    this.newFlowTrigger.set('checklist_completed');
    this.newFlowTemplate.set('checklist');
    this.showCreateModal.set(true);
  }

  confirmCreateFlow() {
    const name = this.newFlowName().trim();
    if (!name) return;

    let initialNodes: FlowNode[] = [];
    let initialEdges: FlowEdge[] = [];

    const tmplKey = this.newFlowTemplate();
    const matched = this.templates.find(t => {
      if (tmplKey === 'checklist') return t.trigger_type === 'checklist_completed';
      if (tmplKey === 'ai') return t.category === 'ai';
      if (tmplKey === 'bug') return t.name.includes('Bug');
      if (tmplKey === 'cms') return t.category === 'cross_platform';
      return false;
    });

    if (matched && tmplKey !== 'blank') {
      initialNodes = JSON.parse(JSON.stringify(matched.nodes));
      initialEdges = JSON.parse(JSON.stringify(matched.edges));
    } else {
      initialNodes = [
        {
          id: `node_${Date.now()}_1`,
          type: 'trigger',
          title: 'Trigger Event',
          subtitle: 'When workspace event occurs',
          x: 80,
          y: 180,
          config: { event: this.newFlowTrigger() }
        }
      ];
      initialEdges = [];
    }

    this.automationService.createAutomation({
      name,
      description: this.newFlowDescription().trim(),
      trigger_type: this.newFlowTrigger(),
      is_active: true,
      nodes: initialNodes,
      edges: initialEdges
    }).subscribe({
      next: (res) => {
        this.showCreateModal.set(false);
        this.loadAutomations(res.id);
        this.showToast(`Created flow "${name}"`);
      },
      error: (err) => alert('Failed to create flow')
    });
  }

  createNewFlow() {
    this.openCreateFlowModal();
  }


  deleteCurrentFlow() {
    const flow = this.automationService.activeFlow();
    if (!flow) return;
    if (!confirm(`Are you sure you want to delete "${flow.name}"?`)) return;

    this.automationService.deleteAutomation(flow.id).subscribe({
      next: () => {
        this.showToast('Automation flow deleted');
        this.loadAutomations();
      }
    });
  }

  applyTemplate(template: FlowTemplate) {
    const flow = this.automationService.activeFlow();
    if (!flow) return;

    const updatedFlow: AutomationFlow = {
      ...flow,
      name: template.name,
      description: template.description,
      trigger_type: template.trigger_type,
      nodes: JSON.parse(JSON.stringify(template.nodes)),
      edges: JSON.parse(JSON.stringify(template.edges))
    };
    this.automationService.activeFlow.set(updatedFlow);
    this.automationService.automations.update(list => list.map(f => f.id === updatedFlow.id ? updatedFlow : f));
    this.selectedNode.set(null);

    this.saveCurrentFlow();
    this.showTemplateModal.set(false);
    this.showToast(`Applied template "${template.name}"`);
  }

  // Canvas Node Operations
  addNode(type: FlowNodeType) {
    const flow = this.automationService.activeFlow();
    let defaultX = 80;
    let defaultY = 160;
    let title = '';
    let subtitle = '';
    let config: Record<string, any> = {};

    if (type === 'trigger') {
      title = 'Trigger Event';
      subtitle = 'When event occurs';
      config = { event: 'card_updated' };
      defaultX = 80;
    } else if (type === 'condition') {
      title = 'Rule Condition';
      subtitle = 'Verify criteria';
      config = { field: 'column_name', operator: 'equals', value: 'In Progress' };
      defaultX = 440;
    } else if (type === 'ai') {
      title = 'AI Auto-Triage';
      subtitle = 'Categorize urgency & labels';
      config = { action_type: 'ai_triage', add_activity: 'Categorized priority and labels' };
      defaultX = 820;
    } else {
      title = 'Execute Action';
      subtitle = 'Perform target action';
      config = { action_type: 'move_card_column', target_column: 'Done' };
      defaultX = 820;
    }

    if (!flow) {
      const newNode: FlowNode = {
        id: `node_${Date.now()}_1`,
        type,
        title,
        subtitle,
        x: defaultX,
        y: defaultY,
        config
      };
      this.automationService.createAutomation({
        name: 'New Automation Flow',
        description: 'Workflow trigger and action rules',
        trigger_type: type === 'trigger' ? (config['event'] || 'checklist_completed') : 'checklist_completed',
        is_active: true,
        nodes: [newNode],
        edges: []
      }).subscribe({
        next: (res) => {
          this.loadAutomations(res.id);
          this.showToast(`Created workflow with ${title}`);
        }
      });
      return;
    }

    const count = flow.nodes.filter(n => n.type === type).length;
    defaultY = 160 + count * 60;

    const newNode: FlowNode = {
      id: `node_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type,
      title,
      subtitle,
      x: defaultX,
      y: defaultY,
      config
    };

    const updatedFlow: AutomationFlow = {
      ...flow,
      nodes: [...flow.nodes, newNode]
    };
    this.automationService.activeFlow.set(updatedFlow);
    this.automationService.automations.update(list => list.map(f => f.id === updatedFlow.id ? updatedFlow : f));
    this.selectedNode.set(newNode);
    this.saveCurrentFlow();
    this.showToast(`Added ${title}`);
  }

  addBlueprint(bp: typeof this.blueprints[0]) {
    const flow = this.automationService.activeFlow();
    let defaultX = 80;
    if (bp.type === 'condition') defaultX = 440;
    else if (bp.type === 'action' || bp.type === 'ai') defaultX = 820;
    let defaultY = 160;

    if (!flow) {
      const newNode: FlowNode = {
        id: `node_${Date.now()}_1`,
        type: bp.type,
        title: bp.title,
        subtitle: bp.subtitle,
        x: defaultX,
        y: defaultY,
        config: JSON.parse(JSON.stringify(bp.config))
      };
      this.automationService.createAutomation({
        name: `${bp.title} Flow`,
        description: bp.subtitle,
        trigger_type: bp.type === 'trigger' ? (bp.config['event'] || 'card_updated') : 'card_updated',
        is_active: true,
        nodes: [newNode],
        edges: []
      }).subscribe({
        next: (res) => {
          this.loadAutomations(res.id);
          this.showToast(`Created workflow with ${bp.title}`);
        }
      });
      return;
    }

    const count = flow.nodes.filter(n => n.type === bp.type).length;
    defaultY = 160 + count * 70;

    const newNode: FlowNode = {
      id: `node_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: bp.type,
      title: bp.title,
      subtitle: bp.subtitle,
      x: defaultX,
      y: defaultY,
      config: JSON.parse(JSON.stringify(bp.config))
    };

    const updatedFlow: AutomationFlow = {
      ...flow,
      nodes: [...flow.nodes, newNode]
    };
    this.automationService.activeFlow.set(updatedFlow);
    this.automationService.automations.update(list => list.map(f => f.id === updatedFlow.id ? updatedFlow : f));
    this.selectedNode.set(newNode);
    this.saveCurrentFlow();
    this.showToast(`Added ${bp.title}`);
  }

  applyRecipe(template: FlowTemplate) {
    const flow = this.automationService.activeFlow();
    if (!flow) {
      this.automationService.createAutomation({
        name: template.name,
        description: template.description,
        trigger_type: template.trigger_type,
        is_active: true,
        nodes: JSON.parse(JSON.stringify(template.nodes)),
        edges: JSON.parse(JSON.stringify(template.edges))
      }).subscribe({
        next: (res) => {
          this.loadAutomations(res.id);
          this.showToast(`Created flow from recipe: "${template.name}"`);
        }
      });
      return;
    }

    const updatedFlow: AutomationFlow = {
      ...flow,
      name: template.name,
      description: template.description,
      trigger_type: template.trigger_type,
      nodes: JSON.parse(JSON.stringify(template.nodes)),
      edges: JSON.parse(JSON.stringify(template.edges))
    };
    this.automationService.activeFlow.set(updatedFlow);
    this.automationService.automations.update(list => list.map(f => f.id === updatedFlow.id ? updatedFlow : f));
    this.selectedNode.set(null);
    this.saveCurrentFlow();
    this.showToast(`Loaded recipe "${template.name}"`);
  }

  deleteNode(node: FlowNode) {
    const flow = this.automationService.activeFlow();
    if (!flow) return;

    const remainingNodes = flow.nodes.filter(n => n.id !== node.id);
    const remainingEdges = flow.edges.filter(e => e.source !== node.id && e.target !== node.id);

    const updatedFlow: AutomationFlow = {
      ...flow,
      nodes: remainingNodes,
      edges: remainingEdges
    };
    this.automationService.activeFlow.set(updatedFlow);
    this.automationService.automations.update(list => list.map(f => f.id === updatedFlow.id ? updatedFlow : f));

    if (this.selectedNode()?.id === node.id) {
      this.selectedNode.set(remainingNodes.length > 0 ? remainingNodes[0] : null);
    }
    this.saveCurrentFlow();
    this.showToast('Node removed');
  }

  connectNodes(sourceNodeId: string, targetNodeId: string) {
    const flow = this.automationService.activeFlow();
    if (!flow || sourceNodeId === targetNodeId) return;

    const exists = flow.edges.some(e => e.source === sourceNodeId && e.target === targetNodeId);
    if (!exists) {
      const newEdge: FlowEdge = {
        id: `edge_${Date.now()}`,
        source: sourceNodeId,
        target: targetNodeId
      };
      const updatedFlow: AutomationFlow = {
        ...flow,
        edges: [...flow.edges, newEdge]
      };
      this.automationService.activeFlow.set(updatedFlow);
      this.automationService.automations.update(list => list.map(f => f.id === updatedFlow.id ? updatedFlow : f));
      this.saveCurrentFlow();
    }
  }

  deleteEdge(edge: FlowEdge) {
    const flow = this.automationService.activeFlow();
    if (!flow) return;
    const remainingEdges = flow.edges.filter(e => e.id !== edge.id);
    const updatedFlow: AutomationFlow = {
      ...flow,
      edges: remainingEdges
    };
    this.automationService.activeFlow.set(updatedFlow);
    this.automationService.automations.update(list => list.map(f => f.id === updatedFlow.id ? updatedFlow : f));
    this.selectedEdge.set(null);
    this.saveCurrentFlow();
  }

  // Node Drag & Drop
  startDragNode(node: FlowNode, event: MouseEvent) {
    // Only drag on header or card body, not inside inputs, buttons, or ports
    const target = event.target as HTMLElement;
    if (['INPUT', 'SELECT', 'BUTTON', 'TEXTAREA'].includes(target.tagName)) return;
    if (target.classList.contains('node-port')) return;

    this.draggingNodeId = node.id;
    this.selectedNode.set(node);
    this.dragOffset = {
      x: event.clientX - node.x,
      y: event.clientY - node.y
    };
    event.stopPropagation();
  }

  // Interactive Linking / Port Connections
  startConnecting(node: FlowNode, portType: 'output' | 'input', event: MouseEvent) {
    event.stopPropagation();
    event.preventDefault();
    this.connectingSourceNode.set(node);
    const canvas = document.getElementById('flowCanvas');
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      this.connectingMousePos.set({
        x: event.clientX - rect.left + canvas.scrollLeft,
        y: event.clientY - rect.top + canvas.scrollTop
      });
    }
  }

  onOutputPortClick(node: FlowNode, event: MouseEvent) {
    event.stopPropagation();
    if (this.connectingSourceNode()?.id === node.id) {
      this.cancelConnecting();
    } else {
      this.startConnecting(node, 'output', event);
    }
  }

  onInputPortClick(node: FlowNode, event: MouseEvent) {
    event.stopPropagation();
    if (this.connectingSourceNode()) {
      this.completeConnection(node, event);
    }
  }

  onInputPortMouseDown(node: FlowNode, event: MouseEvent) {
    event.stopPropagation();
  }

  onPortMouseEnter(node: FlowNode, portType: 'input' | 'output') {
    if (this.connectingSourceNode() && this.connectingSourceNode()?.id !== node.id) {
      this.hoveredTargetNode.set(node);
    }
  }

  onPortMouseLeave(node: FlowNode) {
    if (this.hoveredTargetNode()?.id === node.id) {
      this.hoveredTargetNode.set(null);
    }
  }

  completeConnection(targetNode: FlowNode, event?: MouseEvent) {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    const src = this.connectingSourceNode();
    if (src && src.id !== targetNode.id) {
      this.connectNodes(src.id, targetNode.id);
      this.showToast(`Linked: ${src.title} → ${targetNode.title}`);
    }
    this.cancelConnecting();
  }

  cancelConnecting() {
    this.connectingSourceNode.set(null);
    this.connectingMousePos.set(null);
    this.hoveredTargetNode.set(null);
  }

  onCanvasClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (target.closest('.node-port') || target.closest('.flow-node-card') || target.closest('.flow-wire-base') || target.closest('.wire-delete-badge')) {
      return;
    }
    if (this.connectingSourceNode()) {
      this.cancelConnecting();
    } else {
      this.selectedNode.set(null);
      this.selectedEdge.set(null);
    }
  }

  @HostListener('window:mousemove', ['$event'])
  onMouseMove(event: MouseEvent) {
    if (this.draggingNodeId) {
      const flow = this.automationService.activeFlow();
      if (!flow) return;

      const node = flow.nodes.find(n => n.id === this.draggingNodeId);
      if (node) {
        node.x = Math.max(20, Math.min(1800, event.clientX - this.dragOffset.x));
        node.y = Math.max(20, Math.min(1200, event.clientY - this.dragOffset.y));
      }
    } else if (this.connectingSourceNode()) {
      const canvas = document.getElementById('flowCanvas');
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        this.connectingMousePos.set({
          x: event.clientX - rect.left + canvas.scrollLeft,
          y: event.clientY - rect.top + canvas.scrollTop
        });
      }
    }
  }

  @HostListener('window:mouseup', ['$event'])
  onMouseUp(event?: MouseEvent) {
    if (this.draggingNodeId) {
      this.draggingNodeId = null;
      this.saveCurrentFlow();
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.cancelConnecting();
      this.selectedNode.set(null);
      this.selectedEdge.set(null);
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && this.selectedEdge()) {
      const target = event.target as HTMLElement;
      if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        this.deleteEdge(this.selectedEdge()!);
      }
    }
  }

  // SVG Connection Path Generation
  getEdgePath(edge: FlowEdge): string {
    const flow = this.automationService.activeFlow();
    if (!flow) return '';

    const source = flow.nodes.find(n => n.id === edge.source);
    const target = flow.nodes.find(n => n.id === edge.target);
    if (!source || !target) return '';

    const nodeWidth = 250;
    const nodeHeight = 110;

    const startX = source.x + nodeWidth;
    const startY = source.y + nodeHeight / 2;

    const endX = target.x;
    const endY = target.y + nodeHeight / 2;

    const dx = Math.max(40, Math.abs(endX - startX) * 0.5);

    return `M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`;
  }

  getTempWirePath(): string {
    const src = this.connectingSourceNode();
    const mouse = this.connectingMousePos();
    if (!src || !mouse) return '';

    const nodeWidth = 250;
    const nodeHeight = 110;

    const startX = src.x + nodeWidth;
    const startY = src.y + nodeHeight / 2;
    const endX = mouse.x;
    const endY = mouse.y;

    const dx = Math.max(40, Math.abs(endX - startX) * 0.5);
    return `M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`;
  }

  getEdgeMidpoint(edge: FlowEdge): { x: number; y: number } {
    const flow = this.automationService.activeFlow();
    if (!flow) return { x: 0, y: 0 };
    const source = flow.nodes.find(n => n.id === edge.source);
    const target = flow.nodes.find(n => n.id === edge.target);
    if (!source || !target) return { x: 0, y: 0 };
    const nodeWidth = 250;
    const nodeHeight = 110;
    const startX = source.x + nodeWidth;
    const startY = source.y + nodeHeight / 2;
    const endX = target.x;
    const endY = target.y + nodeHeight / 2;
    return {
      x: (startX + endX) / 2,
      y: (startY + endY) / 2
    };
  }

  // Node Connections in Inspector
  getNodeIncomingEdges(nodeId: string): FlowEdge[] {
    const flow = this.automationService.activeFlow();
    if (!flow) return [];
    return flow.edges.filter(e => e.target === nodeId);
  }

  getNodeOutgoingEdges(nodeId: string): FlowEdge[] {
    const flow = this.automationService.activeFlow();
    if (!flow) return [];
    return flow.edges.filter(e => e.source === nodeId);
  }

  getNodeById(nodeId: string): FlowNode | undefined {
    return this.automationService.activeFlow()?.nodes.find(n => n.id === nodeId);
  }

  getAvailableTargetNodes(sourceNodeId: string): FlowNode[] {
    const flow = this.automationService.activeFlow();
    if (!flow) return [];
    const connectedTargets = new Set(flow.edges.filter(e => e.source === sourceNodeId).map(e => e.target));
    return flow.nodes.filter(n => n.id !== sourceNodeId && !connectedTargets.has(n.id));
  }

  connectFromInspector(targetNodeId: string) {
    const src = this.selectedNode();
    if (!src || !targetNodeId) return;
    this.connectNodes(src.id, targetNodeId);
    this.targetSelectForNode = '';
    const targetNode = this.getNodeById(targetNodeId);
    this.showToast(`Linked: ${src.title} → ${targetNode?.title || 'Target'}`);
  }

  saveCurrentFlow() {
    const flow = this.automationService.activeFlow();
    if (!flow) return;

    const triggerNode = flow.nodes.find(n => n.type === 'trigger');
    if (triggerNode && triggerNode.config['event']) {
      flow.trigger_type = triggerNode.config['event'];
    }

    this.automationService.updateAutomation(flow.id, {
      name: flow.name,
      description: flow.description,
      trigger_type: flow.trigger_type,
      is_active: flow.is_active,
      nodes: flow.nodes,
      edges: flow.edges
    }).subscribe({
      next: () => {
        // Silent update
      },
      error: (err) => console.error('Error saving flow:', err)
    });
  }

  // Execution & Testing
  runTestFlow(commit: boolean = true) {
    const flow = this.automationService.activeFlow();
    if (!flow) return;

    // Trigger visual pulse along wires
    this.isWireAnimating.set(true);
    setTimeout(() => this.isWireAnimating.set(false), 2200);

    this.automationService.executeAutomation(flow.id, { commit }).subscribe({
      next: (res) => {
        this.showTestModal.set(true);
        this.loadRecentLogs();
        this.showToast(res.result.passed ? 'Flow executed successfully' : 'Flow completed (conditions not met)');
      },
      error: (err) => {
        console.error('Error executing flow:', err);
        alert('Failed to execute automation flow.');
      }
    });
  }

  showToast(message: string) {
    this.saveSuccessToast.set(message);
    setTimeout(() => {
      this.saveSuccessToast.set(null);
    }, 3200);
  }
}
