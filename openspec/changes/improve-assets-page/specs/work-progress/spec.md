# Spec Delta

## Purpose

Tells the user how long the work in progress has been running, and whether the page is still hearing from the studio, so that a lost connection is not mistaken for stalled work.

## ADDED Requirements

### Requirement: The running time counts by itself
The system SHALL show the time the work in progress has run so far, and SHALL advance it every second between the studio's answers, starting again from the studio's own figure each time a new one arrives.

#### Scenario: Between two answers
- **WHEN** the studio last reported 40 seconds and three seconds have passed with no new answer
- **THEN** the page shows 43 seconds

#### Scenario: A new answer arrives
- **WHEN** the page shows 43 seconds and the studio then reports 42 seconds
- **THEN** the page shows 42 seconds and goes on counting from there

### Requirement: The page says when the studio has gone quiet
The system SHALL say next to the running time that it has had no word from the studio, and for how long, once more than 15 seconds have passed without a new answer, and SHALL say that it is still trying. The notice SHALL go away when an answer arrives.

#### Scenario: Connection lost
- **WHEN** work is in progress and the studio has not answered for 20 seconds
- **THEN** the page shows, next to the time, that there has been no word from the studio for 20 seconds and that it is still trying

#### Scenario: Connection back
- **WHEN** that notice is shown and the studio answers again
- **THEN** the notice is gone and the time goes on counting

#### Scenario: Short gap
- **WHEN** the studio has not answered for 5 seconds
- **THEN** no notice is shown
