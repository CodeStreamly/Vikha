# The rules' graph

Drawn from `.claude/rules/` by `uv run python scripts/checks/rules_graph.py --write`; the stage `rules` fails while it is behind the files. Each rule is a node, grouped by its folder; an arrow goes from a rule to a rule it links.

```mermaid
flowchart LR
  subgraph dir_agents ["agents"]
    agents_cloud_sessions["cloud-sessions"]
    agents_context7["context7"]
    agents_defects["defects"]
    agents_english["english"]
    agents_facts["facts"]
    agents_gate["gate"]
    agents_hooks["hooks"]
    agents_installed_copy["installed-copy"]
    agents_nearby_pattern["nearby-pattern"]
    agents_one_source["one-source"]
    agents_other_sessions["other-sessions"]
    agents_owner_questions["owner-questions"]
    agents_parallel_work["parallel-work"]
    agents_talking_to_the_owner["talking-to-the-owner"]
    agents_technical_decisions["technical-decisions"]
    agents_writing_rules["writing-rules"]
  end
  subgraph dir_architecture ["architecture"]
    architecture_clean_architecture["clean-architecture"]
    architecture_connectors["connectors"]
    architecture_dependencies["dependencies"]
    architecture_duplication_and_dead_code["duplication-and-dead-code"]
    architecture_page["page"]
    architecture_plugin_and_scripts["plugin-and-scripts"]
    architecture_server["server"]
    architecture_shared_domain["shared-domain"]
    architecture_surfaces_and_packages["surfaces-and-packages"]
    architecture_tests["tests"]
  end
  subgraph dir_calling_an_api ["calling-an-api"]
    calling_an_api_after_reading["after-reading"]
    calling_an_api_before_the_call["before-the-call"]
    calling_an_api_read_the_contract["read-the-contract"]
    calling_an_api_where_the_source_is["where-the-source-is"]
  end
  subgraph dir_code_documentation ["code-documentation"]
    code_documentation_design_marks["design-marks"]
    code_documentation_only_tsdoc["only-tsdoc"]
    code_documentation_scope["scope"]
    code_documentation_shape["shape"]
    code_documentation_tags["tags"]
    code_documentation_tests["tests"]
    code_documentation_tsdoc_syntax["tsdoc-syntax"]
    code_documentation_what_a_block_says["what-a-block-says"]
    code_documentation_where_required["where-required"]
  end
  subgraph dir_database ["database"]
    database_migration_rollbacks["migration-rollbacks"]
    database_migrations_from_the_docs["migrations-from-the-docs"]
    database_migrations_keep_the_data["migrations-keep-the-data"]
    database_migrations["migrations"]
    database_naming["naming"]
    database_production_read_only["production-read-only"]
    database_queries["queries"]
    database_scope["scope"]
    database_table_shape["table-shape"]
  end
  subgraph dir_design ["design"]
    design_only_the_design_system_draws["only-the-design-system-draws"]
    design_ordered_drawn_built["ordered-drawn-built"]
    design_take_every_new_version["take-every-new-version"]
    design_the_design_runs_ahead["the-design-runs-ahead"]
    design_what_stands_on_a_card["what-stands-on-a-card"]
    design_when_the_design_lacks_something["when-the-design-lacks-something"]
    design_who_does_what["who-does-what"]
  end
  subgraph dir_naming ["naming"]
    naming_by_layer["by-layer"]
    naming_files["files"]
    naming_identifiers["identifiers"]
    naming_renaming["renaming"]
    naming_scope["scope"]
    naming_tests["tests"]
    naming_what_holds_each_line["what-holds-each-line"]
    naming_words["words"]
  end
  subgraph dir_product ["product"]
    product_a_project_sets_its_own["a-project-sets-its-own"]
    product_business_and_licence["business-and-licence"]
    product_copy_administrators["copy-administrators"]
    product_established_practice["established-practice"]
    product_foresight["foresight"]
    product_later_not_now["later-not-now"]
    product_meetings["meetings"]
    product_money["money"]
    product_own_copy["own-copy"]
    product_project_knowledge["project-knowledge"]
    product_releases["releases"]
    product_tasks["tasks"]
    product_team["team"]
    product_the_agent["the-agent"]
    product_time_off["time-off"]
    product_vikha_does_it_itself["vikha-does-it-itself"]
    product_what_vikha_is["what-vikha-is"]
    product_workspaces_and_access["workspaces-and-access"]
  end
  subgraph dir_security ["security"]
    security_account_in_none["account-in-none"]
    security_every_endpoint["every-endpoint"]
    security_invitations["invitations"]
    security_row_level_security["row-level-security"]
    security_scope["scope"]
    security_secrets["secrets"]
    security_sessions["sessions"]
    security_sign_in_and_rights_are_proved["sign-in-and-rights-are-proved"]
    security_sign_in_ends["sign-in-ends"]
    security_the_page["the-page"]
    security_what_a_refusal_tells["what-a-refusal-tells"]
  end
  subgraph dir_tests ["tests"]
    tests_by_layer["by-layer"]
    tests_coverage["coverage"]
    tests_every_assertion_can_fail["every-assertion-can-fail"]
    tests_known_bugs["known-bugs"]
    tests_mutation["mutation"]
    tests_red_flags["red-flags"]
    tests_scope["scope"]
    tests_strict_and_true["strict-and-true"]
    tests_test_data["test-data"]
    tests_test_first["test-first"]
    tests_three_laws["three-laws"]
  end
  subgraph dir_types ["types"]
    types_escaping_the_type_system["escaping-the-type-system"]
    types_scope["scope"]
    types_written_this_way["written-this-way"]
  end
  subgraph dir_versioning ["versioning"]
    versioning_commit_messages["commit-messages"]
    versioning_compatibility["compatibility"]
    versioning_migrations["migrations"]
    versioning_the_owners_site["the-owners-site"]
    versioning_upgrade_files["upgrade-files"]
    versioning_what_carries_a_version["what-carries-a-version"]
    versioning_what_is_a_major_change["what-is-a-major-change"]
    versioning_who_changes_a_version["who-changes-a-version"]
  end
  subgraph dir_workflow ["workflow"]
    workflow_a_good_card["a-good-card"]
    workflow_commit_messages["commit-messages"]
    workflow_done_means["done-means"]
    workflow_finish_before_starting["finish-before-starting"]
    workflow_github_runs_only_short_work["github-runs-only-short-work"]
    workflow_never["never"]
    workflow_pull_request_review["pull-request-review"]
    workflow_session_task_list["session-task-list"]
    workflow_staged_pull_requests["staged-pull-requests"]
    workflow_task_copy["task-copy"]
    workflow_tasks["tasks"]
  end
  errors["errors"]
  agents_cloud_sessions --> workflow_staged_pull_requests
  agents_context7 --> database_migrations_from_the_docs
  agents_defects --> tests_known_bugs
  agents_defects --> workflow_tasks
  agents_gate --> workflow_commit_messages
  agents_installed_copy --> agents_gate
  agents_installed_copy --> versioning_the_owners_site
  agents_nearby_pattern --> agents_defects
  agents_one_source --> agents_technical_decisions
  agents_other_sessions --> agents_talking_to_the_owner
  agents_parallel_work --> workflow_finish_before_starting
  agents_talking_to_the_owner --> versioning_compatibility
  agents_writing_rules --> agents_hooks
  architecture_surfaces_and_packages --> architecture_duplication_and_dead_code
  architecture_tests --> tests_coverage
  calling_an_api_after_reading --> workflow_never
  code_documentation_only_tsdoc --> code_documentation_tags
  code_documentation_tags --> agents_defects
  code_documentation_tags --> code_documentation_design_marks
  code_documentation_tags --> code_documentation_tsdoc_syntax
  code_documentation_tests --> tests_every_assertion_can_fail
  database_migrations_keep_the_data --> workflow_never
  database_migrations --> database_migration_rollbacks
  database_migrations --> database_migrations_from_the_docs
  database_migrations --> database_migrations_keep_the_data
  design_ordered_drawn_built --> design_take_every_new_version
  design_ordered_drawn_built --> workflow_finish_before_starting
  design_take_every_new_version --> design_the_design_runs_ahead
  design_what_stands_on_a_card --> agents_defects
  design_when_the_design_lacks_something --> agents_defects
  design_when_the_design_lacks_something --> code_documentation_design_marks
  design_when_the_design_lacks_something --> design_take_every_new_version
  design_when_the_design_lacks_something --> security_what_a_refusal_tells
  naming_by_layer --> workflow_tasks
  naming_identifiers --> naming_by_layer
  naming_identifiers --> naming_what_holds_each_line
  naming_scope --> database_naming
  product_copy_administrators --> product_own_copy
  product_established_practice --> product_a_project_sets_its_own
  product_foresight --> product_tasks
  product_foresight --> product_time_off
  product_foresight --> product_vikha_does_it_itself
  product_money --> product_foresight
  product_own_copy --> product_copy_administrators
  product_releases --> versioning_compatibility
  product_tasks --> product_vikha_does_it_itself
  product_the_agent --> product_a_project_sets_its_own
  product_the_agent --> product_vikha_does_it_itself
  product_vikha_does_it_itself --> product_a_project_sets_its_own
  product_what_vikha_is --> architecture_connectors
  product_what_vikha_is --> product_foresight
  product_what_vikha_is --> product_the_agent
  product_workspaces_and_access --> product_a_project_sets_its_own
  security_account_in_none --> security_invitations
  security_account_in_none --> security_sign_in_ends
  security_every_endpoint --> product_copy_administrators
  security_every_endpoint --> security_account_in_none
  security_every_endpoint --> security_what_a_refusal_tells
  security_scope --> product_later_not_now
  security_scope --> security_sessions
  security_sessions --> security_account_in_none
  security_sessions --> security_invitations
  security_sessions --> security_sign_in_ends
  security_sign_in_and_rights_are_proved --> code_documentation_tags
  security_sign_in_and_rights_are_proved --> tests_mutation
  security_sign_in_and_rights_are_proved --> workflow_finish_before_starting
  security_sign_in_ends --> security_account_in_none
  security_what_a_refusal_tells --> design_when_the_design_lacks_something
  security_what_a_refusal_tells --> security_invitations
  security_what_a_refusal_tells --> security_sign_in_and_rights_are_proved
  tests_coverage --> security_sign_in_and_rights_are_proved
  tests_coverage --> tests_every_assertion_can_fail
  tests_coverage --> tests_mutation
  tests_known_bugs --> agents_defects
  tests_mutation --> agents_defects
  tests_mutation --> security_sign_in_and_rights_are_proved
  tests_scope --> architecture_tests
  tests_scope --> naming_tests
  tests_strict_and_true --> tests_known_bugs
  tests_strict_and_true --> tests_mutation
  tests_test_data --> workflow_never
  tests_test_first --> tests_known_bugs
  tests_test_first --> tests_mutation
  tests_three_laws --> tests_known_bugs
  versioning_commit_messages --> versioning_what_is_a_major_change
  versioning_commit_messages --> workflow_commit_messages
  versioning_compatibility --> product_releases
  versioning_compatibility --> versioning_upgrade_files
  versioning_compatibility --> versioning_what_is_a_major_change
  versioning_the_owners_site --> agents_installed_copy
  versioning_the_owners_site --> tests_mutation
  versioning_the_owners_site --> versioning_who_changes_a_version
  versioning_what_carries_a_version --> product_releases
  versioning_what_is_a_major_change --> versioning_compatibility
  versioning_what_is_a_major_change --> versioning_upgrade_files
  versioning_who_changes_a_version --> architecture_dependencies
  versioning_who_changes_a_version --> versioning_the_owners_site
  workflow_a_good_card --> design_ordered_drawn_built
  workflow_a_good_card --> design_what_stands_on_a_card
  workflow_a_good_card --> design_who_does_what
  workflow_commit_messages --> agents_defects
  workflow_commit_messages --> versioning_upgrade_files
  workflow_done_means --> agents_cloud_sessions
  workflow_done_means --> agents_defects
  workflow_done_means --> agents_gate
  workflow_done_means --> workflow_staged_pull_requests
  workflow_finish_before_starting --> design_what_stands_on_a_card
  workflow_finish_before_starting --> versioning_the_owners_site
  workflow_github_runs_only_short_work --> agents_cloud_sessions
  workflow_github_runs_only_short_work --> agents_gate
  workflow_github_runs_only_short_work --> versioning_who_changes_a_version
  workflow_session_task_list --> workflow_tasks
  workflow_staged_pull_requests --> workflow_a_good_card
  workflow_tasks --> agents_defects
  workflow_tasks --> design_what_stands_on_a_card
  workflow_tasks --> workflow_a_good_card
  workflow_tasks --> workflow_task_copy
```
