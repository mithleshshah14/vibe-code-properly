Feature: The commit check in projects without a package.json

  Scenario: a Python project with the steps done
    Given a Python project with a changed file, a spec with a plan and a test named "test_break_empty"
    When Claude commits
    Then the commit goes through
    And I am told that the check did not run the tests

  Scenario: only documents changed
    Given a Flutter project where only the README changed
    When Claude commits
    Then the commit goes through

  @break
  Scenario: the steps were skipped
    Given a Flutter project with a new screen and nothing else
    When Claude commits
    Then the commit is refused
    And it asks for a spec, and for a breaking test

  @break
  Scenario: the word "break" outside a test
    Given a Python project where only the app code contains "break: "
    When Claude commits
    Then the commit is refused, because there is no breaking test
