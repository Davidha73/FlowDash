import taskflowIcon from '../../assets/icons/taskflow.svg';

export const VIEW_HTML = `<div id="tf-app-shell">
  <header class="tf-topbar">
    <div class="tf-topbar-left">
      <img class="brand-mark" src="${taskflowIcon}" alt="" aria-hidden="true" />
      <span class="brand-title">TaskFlow</span>
      <button
        id="tf-btn-switch-flowsuite"
        class="icon-btn subtle-dash-btn"
        type="button"
        title="Switch to FlowSuite"
        aria-label="Switch to FlowSuite"
      >
        <i data-lucide="square-arrow-down-left-enter"></i>
      </button>
      <button
        id="tf-btn-settings"
        class="icon-btn"
        type="button"
        title="TaskFlow Settings"
        aria-label="TaskFlow Settings"
      >
        <i data-lucide="ellipsis-vertical"></i>
      </button>
      <button
        id="tf-btn-toggle-sidebar"
        class="icon-btn"
        type="button"
        title="Toggle Projects Sidebar"
        aria-label="Toggle Projects Sidebar"
      >
        <i data-lucide="panel-left"></i>
      </button>
      <button
        id="tf-btn-close-app"
        class="icon-btn danger-hover"
        type="button"
        title="Close TaskFlow"
        aria-label="Close TaskFlow"
      >
        <i data-lucide="power"></i>
      </button>
    </div>

    <div class="tf-topbar-center">
      <div class="tf-search-wrap">
        <i data-lucide="search" class="tf-search-icon"></i>
        <input
          id="tf-global-search-input"
          type="search"
          placeholder="Search projects, tasks, #tags, links…"
          autocomplete="off"
        />
        <div id="tf-global-search-results" class="tf-search-dropdown hidden"></div>
      </div>
    </div>

    <div class="tf-topbar-right">
      <button id="tf-btn-back-dashboard" class="btn-secondary hidden" type="button">
        <i data-lucide="arrow-left"></i>
        <span>All Projects</span>
      </button>
      <button id="tf-btn-new-project" class="btn-primary" type="button">
        <i data-lucide="plus"></i>
        <span>New Project</span>
      </button>
    </div>
  </header>

  <div class="tf-workspace-body">
    <aside id="tf-sidebar" class="tf-sidebar" aria-label="Projects">
      <div class="tf-sidebar-section">
        <button id="tf-btn-nav-dashboard" class="tf-sidebar-item is-active" type="button">
          <span class="tf-sidebar-item-left">
            <i data-lucide="layout-dashboard"></i>
            <span>Projects Overview</span>
          </span>
          <span id="tf-sidebar-total-count" class="tf-sidebar-count">0</span>
        </button>
      </div>

      <div id="tf-sidebar-project-views" class="tf-sidebar-section hidden">
        <div class="tf-sidebar-heading-row">
          <span id="tf-sidebar-active-proj-name" class="tf-sidebar-heading">Project Views</span>
        </div>
        <button id="tf-btn-subpage-board" class="tf-sidebar-item is-active" type="button">
          <span class="tf-sidebar-item-left">
            <i data-lucide="kanban"></i>
            <span>Kanban Board</span>
          </span>
        </button>
        <button id="tf-btn-subpage-calendar" class="tf-sidebar-item" type="button">
          <span class="tf-sidebar-item-left">
            <i data-lucide="calendar"></i>
            <span>Calendar</span>
          </span>
        </button>

        <div class="tf-sidebar-heading-row tf-sidebar-links-heading">
          <span class="tf-sidebar-heading">Suite Links</span>
          <button
            id="tf-btn-project-add-link"
            class="tf-sidebar-add-btn"
            type="button"
            title="Link NoteFlow note or WordFlow/BoardFlow file"
            aria-label="Link FlowSuite item"
          >
            <i data-lucide="plus"></i>
          </button>
        </div>
        <div id="tf-sidebar-project-links" class="tf-sidebar-links-list"></div>
      </div>

      <div class="tf-sidebar-heading-row">
        <span class="tf-sidebar-heading">Open Projects</span>
      </div>
      <nav id="tf-sidebar-open-projects" class="tf-sidebar-list" aria-label="Open projects"></nav>

      <div id="tf-sidebar-completed-heading" class="tf-sidebar-heading-row hidden">
        <span class="tf-sidebar-heading">Completed</span>
      </div>
      <nav id="tf-sidebar-completed-projects" class="tf-sidebar-list" aria-label="Completed projects"></nav>
    </aside>

    <main class="tf-main">
      <!-- Projects Dashboard View -->
      <section id="tf-dashboard-view" class="tf-dashboard-view" aria-label="Projects Dashboard">
        <div class="tf-section-header">
          <div class="tf-section-title-group">
            <h1 class="tf-page-title">Open Projects</h1>
            <span id="tf-open-projects-count" class="tf-section-count">0</span>
          </div>
        </div>
        <div id="tf-open-projects-grid" class="tf-projects-grid"></div>
        <div id="tf-open-projects-empty" class="tf-empty-state hidden">
          <p class="tf-empty-title">No projects yet</p>
          <p class="tf-empty-sub">Create a project to start organizing tasks on a Kanban board or calendar.</p>
          <button id="tf-btn-empty-new-project" class="btn-primary" type="button">
            <i data-lucide="plus"></i>
            <span>Create First Project</span>
          </button>
        </div>

        <div id="tf-completed-projects-section" class="tf-completed-section hidden">
          <div class="tf-section-header">
            <div class="tf-section-title-group">
              <h2 class="tf-section-title">Completed Projects</h2>
              <span id="tf-completed-projects-count" class="tf-section-count">0</span>
            </div>
          </div>
          <div id="tf-completed-projects-grid" class="tf-projects-grid"></div>
        </div>
      </section>

      <!-- Project Workspace View -->
      <section id="tf-workspace-view" class="tf-workspace-view hidden" aria-label="Project Workspace">
        <div class="tf-workspace-header">
          <div class="tf-workspace-title-wrap">
            <h1 id="tf-workspace-project-title" class="tf-workspace-title">Project</h1>
            <span id="tf-workspace-project-stats" class="tf-workspace-stats"></span>
          </div>
          <div class="tf-subpage-tabs" role="tablist" aria-label="Project Views">
            <button id="tf-tab-board" class="tf-subpage-tab is-active" type="button" role="tab" aria-selected="true">
              <i data-lucide="kanban"></i>
              <span>Board</span>
            </button>
            <button id="tf-tab-calendar" class="tf-subpage-tab" type="button" role="tab" aria-selected="false">
              <i data-lucide="calendar"></i>
              <span>Calendar</span>
            </button>
          </div>
        </div>

        <div id="tf-board-filter-bar" class="tf-filter-bar" aria-label="Filter tasks">
          <div class="tf-filter-search-wrap">
            <i data-lucide="search" class="tf-filter-search-icon"></i>
            <input id="tf-filter-query" class="tf-filter-input" type="search" placeholder="Filter tasks…" autocomplete="off" />
          </div>

          <div id="tf-filter-priority-wrap" class="tf-filter-dropdown">
            <button id="tf-filter-priority-btn" class="tf-filter-pill-btn" type="button" aria-haspopup="menu" aria-expanded="false">
              <span id="tf-filter-priority-label" class="tf-filter-pill-label">Priority</span>
              <i data-lucide="chevron-down" class="tf-filter-chevron"></i>
            </button>
            <div id="tf-filter-priority-menu" class="tf-filter-popover hidden" role="menu">
              <button class="tf-filter-option is-active" data-filter-value="" type="button" role="menuitem">All Priorities</button>
              <button class="tf-filter-option" data-filter-value="urgent" type="button" role="menuitem">Urgent</button>
              <button class="tf-filter-option" data-filter-value="high" type="button" role="menuitem">High</button>
              <button class="tf-filter-option" data-filter-value="medium" type="button" role="menuitem">Medium</button>
              <button class="tf-filter-option" data-filter-value="low" type="button" role="menuitem">Low</button>
            </div>
          </div>

          <div id="tf-filter-tag-wrap" class="tf-filter-dropdown">
            <button id="tf-filter-tag-btn" class="tf-filter-pill-btn" type="button" aria-haspopup="menu" aria-expanded="false">
              <span id="tf-filter-tag-label" class="tf-filter-pill-label">Tag</span>
              <i data-lucide="chevron-down" class="tf-filter-chevron"></i>
            </button>
            <div id="tf-filter-tag-menu" class="tf-filter-popover hidden" role="menu">
              <button class="tf-filter-option is-active" data-filter-value="" type="button" role="menuitem">All Tags</button>
            </div>
          </div>

          <div id="tf-filter-due-wrap" class="tf-filter-dropdown">
            <button id="tf-filter-due-btn" class="tf-filter-pill-btn" type="button" aria-haspopup="menu" aria-expanded="false">
              <span id="tf-filter-due-label" class="tf-filter-pill-label">Due Date</span>
              <i data-lucide="chevron-down" class="tf-filter-chevron"></i>
            </button>
            <div id="tf-filter-due-menu" class="tf-filter-popover hidden" role="menu">
              <button class="tf-filter-option is-active" data-filter-value="all" type="button" role="menuitem">All Dates</button>
              <button class="tf-filter-option" data-filter-value="due" type="button" role="menuitem">Overdue &amp; Today</button>
              <button class="tf-filter-option" data-filter-value="has-date" type="button" role="menuitem">Has Due Date</button>
            </div>
          </div>

          <button id="tf-btn-clear-filters" class="tf-filter-clear-btn hidden" type="button">
            <i data-lucide="x"></i>
            <span>Clear</span>
          </button>
        </div>

        <div id="tf-kanban-board" class="tf-kanban-board"></div>

        <div id="tf-calendar-view" class="tf-calendar-view hidden">
          <div class="tf-cal-toolbar">
            <h2 id="tf-cal-month-label" class="tf-cal-month-label"></h2>
            <div class="tf-cal-nav-group">
              <button id="tf-cal-prev" class="btn-secondary" type="button" aria-label="Previous month">
                <i data-lucide="chevron-left"></i>
              </button>
              <button id="tf-cal-today" class="btn-secondary" type="button">Today</button>
              <button id="tf-cal-next" class="btn-secondary" type="button" aria-label="Next month">
                <i data-lucide="chevron-right"></i>
              </button>
            </div>
          </div>
          <div class="tf-cal-weekdays">
            <span>Sun</span>
            <span>Mon</span>
            <span>Tue</span>
            <span>Wed</span>
            <span>Thu</span>
            <span>Fri</span>
            <span>Sat</span>
          </div>
          <div id="tf-calendar-grid" class="tf-calendar-grid"></div>
        </div>
      </section>
    </main>
  </div>

  <!-- Task Detail Modal -->
  <div id="tf-task-modal-backdrop" class="tf-modal-backdrop hidden">
    <div id="tf-task-modal" class="tf-task-modal" role="dialog" aria-modal="true" aria-label="Task Details">
      <div class="tf-modal-header">
        <input
          id="tf-task-title-input"
          class="tf-task-modal-title"
          type="text"
          placeholder="Task title…"
          autocomplete="off"
        />
        <div class="tf-modal-header-actions">
          <button id="tf-btn-task-fullscreen" class="icon-btn" type="button" title="Toggle Fullscreen" aria-label="Toggle Fullscreen">
            <i data-lucide="maximize-2"></i>
          </button>
          <button id="tf-btn-task-delete" class="icon-btn danger-hover" type="button" title="Delete Task" aria-label="Delete Task">
            <i data-lucide="trash-2"></i>
          </button>
          <button id="tf-btn-task-close" class="icon-btn" type="button" title="Close (Esc)" aria-label="Close">
            <i data-lucide="x"></i>
          </button>
        </div>
      </div>

      <div class="tf-task-meta-grid">
        <label class="tf-meta-field">
          <span class="tf-meta-label">Column</span>
          <select id="tf-task-col-select" class="tf-select"></select>
        </label>
        <label class="tf-meta-field">
          <span class="tf-meta-label">Priority</span>
          <select id="tf-task-priority-select" class="tf-select">
            <option value="">None</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </label>
        <div class="tf-meta-field">
          <span class="tf-meta-label">Due Date</span>
          <div class="tf-due-input-row">
            <input id="tf-task-due-input" class="tf-date-input" type="date" aria-label="Due Date" />
            <button id="tf-btn-clear-due" class="btn-ghost" type="button">Clear</button>
          </div>
        </div>
        <label class="tf-meta-field">
          <span class="tf-meta-label">Repeat</span>
          <select id="tf-task-recurrence-select" class="tf-select">
            <option value="">Does not repeat</option>
            <option value="daily">Daily</option>
            <option value="weekdays">Weekdays (Mon–Fri)</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>
      </div>

      <div class="tf-task-modal-body">
        <div class="tf-task-editor-pane">
          <div class="tf-desc-header">
            <div class="tf-desc-tabs">
              <button id="tf-btn-desc-write" class="tf-desc-tab is-active" type="button">Write</button>
              <button id="tf-btn-desc-preview" class="tf-desc-tab" type="button">Preview</button>
            </div>
            <div id="tf-md-toolbar" class="tf-md-toolbar">
              <button class="tf-tool-btn" data-md-fmt="bold" type="button" title="Bold (Ctrl+B)"><i data-lucide="bold"></i></button>
              <button class="tf-tool-btn" data-md-fmt="italic" type="button" title="Italic (Ctrl+I)"><i data-lucide="italic"></i></button>
              <button class="tf-tool-btn" data-md-fmt="strike" type="button" title="Strikethrough"><i data-lucide="strikethrough"></i></button>
              <button class="tf-tool-btn" data-md-fmt="code" type="button" title="Code"><i data-lucide="square-code"></i></button>
              <button class="tf-tool-btn" data-md-fmt="h2" type="button" title="Heading"><i data-lucide="heading-2"></i></button>
              <button class="tf-tool-btn" data-md-fmt="ul" type="button" title="Bullet List"><i data-lucide="list"></i></button>
              <button class="tf-tool-btn" data-md-fmt="ol" type="button" title="Numbered List"><i data-lucide="list-ordered"></i></button>
              <button class="tf-tool-btn" data-md-fmt="checklist" type="button" title="Add Checklist Item"><i data-lucide="check-square"></i></button>
            </div>
          </div>

          <div id="tf-task-checklist-bar" class="tf-checklist-bar hidden">
            <progress id="tf-task-checklist-progress" class="tf-progress" max="1" value="0"></progress>
            <span id="tf-task-checklist-label" class="tf-checklist-label"></span>
          </div>

          <textarea
            id="tf-task-desc-input"
            class="tf-task-desc-textarea"
            placeholder="Write task details in Markdown… Use - [ ] for checklist items."
          ></textarea>
          <div id="tf-task-desc-preview" class="tf-task-desc-preview hidden"></div>
        </div>

        <aside class="tf-task-side-pane">
          <section class="tf-side-block">
            <div class="tf-side-block-header">
              <span class="tf-side-block-title">Tags</span>
            </div>
            <div id="tf-task-tags-list" class="tf-task-tags-pool"></div>
            <div class="tf-inline-add-row">
              <input id="tf-task-new-tag-input" class="tf-input-sm" type="text" placeholder="Add tag…" autocomplete="off" />
              <button id="tf-btn-task-add-tag" class="btn-secondary" type="button">Add</button>
            </div>
          </section>

          <section class="tf-side-block">
            <div class="tf-side-block-header">
              <span class="tf-side-block-title">FlowSuite Links</span>
              <button id="tf-btn-task-add-link" class="btn-ghost" type="button">
                <i data-lucide="link-2"></i>
                <span>Link Note / Doc</span>
              </button>
            </div>
            <div id="tf-task-links-list" class="tf-side-list"></div>
          </section>

          <section class="tf-side-block">
            <div class="tf-side-block-header">
              <span class="tf-side-block-title">Attachments</span>
              <button id="tf-btn-task-attach-file" class="btn-ghost" type="button">
                <i data-lucide="upload"></i>
                <span>Attach File</span>
              </button>
            </div>
            <div id="tf-task-attach-dropzone" class="tf-attach-dropzone">
              Drop files here to attach locally
            </div>
            <div id="tf-task-attachments-list" class="tf-side-list"></div>
          </section>
        </aside>
      </div>

      <div class="tf-task-modal-footer">
        <span id="tf-task-save-status" class="tf-task-save-status">All changes saved</span>
        <button id="tf-btn-task-done" class="btn-primary" type="button">Done</button>
      </div>
    </div>
  </div>

  <!-- New Project Modal -->
  <div id="tf-new-project-backdrop" class="tf-modal-backdrop hidden">
    <div class="tf-dialog-modal" role="dialog" aria-modal="true" aria-label="New Project">
      <div class="tf-dialog-header">
        <h2 class="tf-dialog-title">New Project</h2>
        <button id="tf-btn-close-new-project" class="icon-btn" type="button" aria-label="Close">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div class="tf-dialog-body">
        <label class="tf-field-label" for="tf-new-project-title">Project Name</label>
        <input id="tf-new-project-title" class="tf-input" type="text" placeholder="e.g., Q4 Product Launch" autocomplete="off" />
        <div class="tf-field-label">Starter Template</div>
        <div id="tf-new-project-templates" class="tf-template-grid"></div>
      </div>
      <div class="tf-dialog-footer">
        <button id="tf-btn-cancel-new-project" class="btn-secondary" type="button">Cancel</button>
        <button id="tf-btn-confirm-new-project" class="btn-primary" type="button">Create Project</button>
      </div>
    </div>
  </div>

  <!-- Rename Project Modal -->
  <div id="tf-rename-project-backdrop" class="tf-modal-backdrop hidden">
    <div class="tf-dialog-modal tf-dialog-sm" role="dialog" aria-modal="true" aria-label="Rename Project">
      <div class="tf-dialog-header">
        <h2 class="tf-dialog-title">Rename Project</h2>
        <button id="tf-btn-close-rename-project" class="icon-btn" type="button" aria-label="Close">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div class="tf-dialog-body">
        <label class="tf-field-label" for="tf-rename-project-input">Project Name</label>
        <input id="tf-rename-project-input" class="tf-input" type="text" autocomplete="off" />
      </div>
      <div class="tf-dialog-footer">
        <button id="tf-btn-cancel-rename-project" class="btn-secondary" type="button">Cancel</button>
        <button id="tf-btn-confirm-rename-project" class="btn-primary" type="button">Save</button>
      </div>
    </div>
  </div>

  <!-- Calendar Quick Create Modal -->
  <div id="tf-cal-quick-backdrop" class="tf-modal-backdrop hidden">
    <div class="tf-dialog-modal tf-dialog-sm" role="dialog" aria-modal="true" aria-label="New Task">
      <div class="tf-dialog-header">
        <h2 class="tf-dialog-title">New Task</h2>
        <button id="tf-btn-close-cal-quick" class="icon-btn" type="button" aria-label="Close">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div class="tf-dialog-body">
        <div id="tf-cal-quick-date-label" class="tf-muted-hint"></div>
        <label class="tf-field-label" for="tf-cal-quick-title">Task Title</label>
        <input id="tf-cal-quick-title" class="tf-input" type="text" placeholder="Task title…" autocomplete="off" />
        <label class="tf-field-label" for="tf-cal-quick-col">Column</label>
        <select id="tf-cal-quick-col" class="tf-select"></select>
      </div>
      <div class="tf-dialog-footer">
        <button id="tf-btn-cancel-cal-quick" class="btn-secondary" type="button">Cancel</button>
        <button id="tf-btn-confirm-cal-quick" class="btn-primary" type="button">Add Task</button>
      </div>
    </div>
  </div>

  <!-- Suite Link Picker Modal -->
  <div id="tf-suite-link-backdrop" class="tf-modal-backdrop hidden">
    <div class="tf-dialog-modal" role="dialog" aria-modal="true" aria-label="Link FlowSuite Item">
      <div class="tf-dialog-header">
        <h2 class="tf-dialog-title">Link FlowSuite Note or Document</h2>
        <button id="tf-btn-close-suite-link" class="icon-btn" type="button" aria-label="Close">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div class="tf-dialog-body">
        <div class="tf-picker-tabs">
          <button class="tf-picker-tab is-active" data-picker-tab="noteflow" type="button">NoteFlow Notes</button>
          <button class="tf-picker-tab" data-picker-tab="docs" type="button">WordFlow &amp; BoardFlow</button>
        </div>
        <input id="tf-suite-link-search" class="tf-input" type="search" placeholder="Filter items…" autocomplete="off" />
        <div id="tf-suite-link-list" class="tf-picker-list"></div>
      </div>
      <div class="tf-dialog-footer">
        <button id="tf-btn-browse-suite-file" class="btn-secondary hidden" type="button">
          <i data-lucide="folder-open"></i>
          <span>Browse File…</span>
        </button>
      </div>
    </div>
  </div>

  <!-- Confirm Delete Modal -->
  <div id="tf-confirm-backdrop" class="tf-modal-backdrop hidden">
    <div class="tf-dialog-modal tf-dialog-sm" role="alertdialog" aria-modal="true" aria-labelledby="tf-confirm-title" aria-describedby="tf-confirm-message">
      <div class="tf-dialog-header">
        <h2 id="tf-confirm-title" class="tf-dialog-title">Confirm Delete</h2>
      </div>
      <div class="tf-dialog-body">
        <p id="tf-confirm-message" class="tf-confirm-message"></p>
      </div>
      <div class="tf-dialog-footer">
        <button id="tf-btn-confirm-cancel" class="btn-secondary" type="button">Cancel</button>
        <button id="tf-btn-confirm-ok" class="btn-danger" type="button">Delete</button>
      </div>
    </div>
  </div>

  <!-- Import NoteFlow Note Modal -->
  <div id="tf-import-note-backdrop" class="tf-modal-backdrop hidden">
    <div class="tf-dialog-modal" role="dialog" aria-modal="true" aria-label="Import Note to TaskFlow">
      <div class="tf-dialog-header">
        <h2 class="tf-dialog-title">Send Note to TaskFlow</h2>
        <button id="tf-btn-close-import-note" class="icon-btn" type="button" aria-label="Close">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div class="tf-dialog-body">
        <div id="tf-import-note-title" class="tf-import-note-preview"></div>

        <label class="tf-field-label" for="tf-import-project-select">Target Project</label>
        <select id="tf-import-project-select" class="tf-select"></select>

        <label class="tf-field-label" for="tf-import-column-select">Target Column</label>
        <select id="tf-import-column-select" class="tf-select"></select>

        <div class="tf-field-label">Import Mode</div>
        <div class="tf-import-modes">
          <label class="tf-import-mode-card">
            <input type="radio" name="tf-import-mode" value="single" checked />
            <div class="tf-import-mode-text">
              <span class="tf-import-mode-title">Single task</span>
              <span class="tf-import-mode-desc">Keep the full note as one task with checklists &amp; back-link.</span>
            </div>
          </label>
          <label id="tf-import-split-label" class="tf-import-mode-card">
            <input type="radio" name="tf-import-mode" value="split" />
            <div class="tf-import-mode-text">
              <span id="tf-import-split-title" class="tf-import-mode-title">Split list items into separate tasks</span>
              <span id="tf-import-split-desc" class="tf-import-mode-desc">Create one task per checklist or list item.</span>
            </div>
          </label>
          <label id="tf-import-append-label" class="tf-import-mode-card">
            <input type="radio" name="tf-import-mode" value="append" />
            <div class="tf-import-mode-text">
              <span class="tf-import-mode-title">Add to existing task</span>
              <span class="tf-import-mode-desc">Append the dropped text to an existing task's description.</span>
            </div>
          </label>
        </div>
        <div id="tf-import-existing-task-wrap" class="hidden">
          <label class="tf-field-label" for="tf-import-task-select">Target Task</label>
          <select id="tf-import-task-select" class="tf-select"></select>
        </div>
      </div>
      <div class="tf-dialog-footer">
        <button id="tf-btn-cancel-import-note" class="btn-secondary" type="button">Cancel</button>
        <button id="tf-btn-confirm-import-note" class="btn-primary" type="button">Create Task(s)</button>
      </div>
    </div>
  </div>

  <!-- Settings Modal -->
  <div id="tf-settings-overlay" class="settings-overlay hidden">
    <div class="settings-drawer" role="dialog" aria-modal="true" aria-label="TaskFlow Settings">
      <div class="settings-sidebar">
        <div class="settings-sidebar-header">
          <span class="settings-sidebar-title">Settings</span>
        </div>
        <nav class="settings-nav">
          <button class="settings-nav-item is-active" data-section="appearance" type="button">
            <i data-lucide="sun"></i>
            <span>Appearance &amp; Board</span>
          </button>
          <button id="tf-settings-nav-project" class="settings-nav-item hidden" data-section="project" type="button">
            <i data-lucide="sliders-horizontal"></i>
            <span>Project Setup</span>
          </button>
          <button class="settings-nav-item" data-section="storage" type="button">
            <i data-lucide="folder-open"></i>
            <span>Storage</span>
          </button>
        </nav>
      </div>

      <div class="settings-content">
        <div class="settings-content-header">
          <h2 class="settings-heading">TaskFlow Preferences</h2>
          <button id="tf-btn-close-settings" class="icon-btn" type="button" aria-label="Close Settings">
            <i data-lucide="x"></i>
          </button>
        </div>

        <div class="settings-sections">
          <div id="tf-settings-section-appearance" class="settings-section is-active">
            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-label">Theme</div>
                <div class="setting-desc">Shared across all FlowSuite apps.</div>
              </div>
              <div class="segmented-control">
                <button class="seg-btn" data-tf-theme="system" type="button">
                  <i data-lucide="monitor"></i>
                  <span>System</span>
                </button>
                <button class="seg-btn" data-tf-theme="light" type="button">
                  <i data-lucide="sun"></i>
                  <span>Light</span>
                </button>
                <button class="seg-btn" data-tf-theme="dark" type="button">
                  <i data-lucide="moon"></i>
                  <span>Dark</span>
                </button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-label">Compact Task Cards</div>
                <div class="setting-desc">Reduce card padding and spacing on Kanban boards.</div>
              </div>
              <label class="switch">
                <input id="tf-setting-compact-cards" type="checkbox" />
                <span class="switch-slider"></span>
              </label>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-label">Show Tags on Cards</div>
                <div class="setting-desc">Display project tags directly on Kanban cards.</div>
              </div>
              <label class="switch">
                <input id="tf-setting-show-tags" type="checkbox" />
                <span class="switch-slider"></span>
              </label>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-label">Show Card Previews</div>
                <div class="setting-desc">Show description snippets and image attachment thumbnails on Kanban cards.</div>
              </div>
              <label class="switch">
                <input id="tf-setting-show-previews" type="checkbox" />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>

          <div id="tf-settings-section-project" class="settings-section">
            <div class="setting-row setting-row-col">
              <div class="setting-info">
                <div class="setting-label">Board Columns</div>
                <div class="setting-desc">Rename, recolor, and reorder columns for the current project.</div>
              </div>
              <div id="tf-settings-columns-list" class="tf-settings-cols-list"></div>
            </div>

            <div class="setting-row setting-row-col">
              <div class="setting-info">
                <div class="setting-label">Project Tags</div>
                <div class="setting-desc">Manage tags shared across tasks in this project.</div>
              </div>
              <div id="tf-settings-tags-list" class="tf-settings-tags-list"></div>
              <div class="tf-inline-add-row">
                <input id="tf-settings-new-tag-input" class="tf-input-sm" type="text" placeholder="New tag name…" autocomplete="off" />
                <button id="tf-settings-add-tag-btn" class="btn-secondary" type="button">Add Tag</button>
              </div>
            </div>
          </div>

          <div id="tf-settings-section-storage" class="settings-section">
            <div class="setting-row setting-row-col">
              <div class="setting-info">
                <div class="setting-label">TaskFlow Projects Folder</div>
                <div class="setting-desc">Projects and local task attachments are stored in this folder.</div>
                <div id="tf-setting-tasks-dir" class="setting-path-box"></div>
              </div>
              <div class="setting-btn-group">
                <button id="tf-btn-change-tasks-dir" class="btn-secondary" type="button">
                  <i data-lucide="folder-open"></i>
                  <span>Choose Folder…</span>
                </button>
                <button id="tf-btn-reset-tasks-dir" class="btn-ghost" type="button">
                  Reset to Default
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="settings-footer">
          <button id="tf-btn-settings-done" class="btn-primary" type="button">Done</button>
        </div>
      </div>
    </div>
  </div>
</div>`;
