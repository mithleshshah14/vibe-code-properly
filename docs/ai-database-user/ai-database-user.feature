Feature: A database user of its own for Claude

  Scenario: there is no user for Claude yet
    Given my app has a live database and no "ai_agent" user
    When Claude needs to look at the data
    Then Claude stops and gives me the commands to create "ai_agent"
    And it tells me not to type the password in the chat
    And it waits until I say it is done

  Scenario: Claude reads the live database
    Given "ai_agent" exists
    When Claude reads as "ai_agent"
    Then the command goes through

  Scenario: a database on my own computer
    When Claude opens a database on "localhost" with another user
    Then the command goes through

  @break
  Scenario: the app's own login
    When Claude opens the database with "$DATABASE_URL"
    Then the command is refused, also when it only reads
    And the message says how to create "ai_agent"

  @break
  Scenario: another user beside the right one
    When Claude names both "ai_agent" and "postgres" in one command
    Then the command is refused

  @break
  Scenario: Claude tries to change the live database as "ai_agent"
    Given "ai_agent" can only read the live database
    When the change reaches the database
    Then the database itself refuses it
