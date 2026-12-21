#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================
user_problem_statement: "Desktop website (/app/web) that is now a SEPARATE entity from the Expo phone app: own server copy (web/backend), own database (test_database_web), own accounts/JWT, Stripe $9.99/month card subscription. Phone app unchanged except subscription link removed."

backend:
  - task: "Website server separated (own DB + JWT) mounted at /api/site"
    implemented: true
    working: true
    file: "/app/web/backend/server.py, /app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "DB FIX: website now uses the DB_NAME database with web_-prefixed collections (web_users, web_builds, web_team_prices, web_promo_codes, web_payment_transactions, ...) instead of a second database; phone collections untouched. All website endpoints are /api/site/api/... (auth, builds, team, prices, admin, promos, payments). Website data = test_database.web_* collections; phone data = test_database plain collections. Website tokens are rejected by phone /api/auth/me and vice versa. Phone server no longer has /api/payments/* or /api/auth/mobile-subscription (404). /api/stripe/webhook forwards to website (bogus -> 400). /api/site/api/auth/me has web_subscribed but no mobile_subscribed."
        - working: true
          agent: "testing"
          comment: "All backend checks passed via public URL."
  - task: "Website Stripe subscription"
    implemented: true
    working: true
    file: "/app/web/backend/web_payments.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Same contract as before, under /api/site/api/payments/*: plans, subscription (no mobile field), checkout {return_url} (webpay 200, webpro 409, webguest 403, foreign host 400), status/{id}, cancel/resume/portal 404 without sub."

        - working: true
          agent: "testing"
          comment: "All backend checks passed via public URL."
  - task: "Live website pages published (web/site copy)"
    implemented: true
    working: true
    file: "/app/web/scripts/copy-site.mjs, /app/backend/server.py, /app/web/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Live /api/web showed 'Website isn't built yet' because web/dist is gitignored. yarn build now copies dist -> web/site (not ignored); servers serve web/site first (fallback dist)."
        - working: true
          agent: "testing"
          comment: "Verified: web/site not git-ignored (untracked/publishable), web/dist ignored; index.html assets exist, site==dist; public+localhost /api/web/, /planner, /blueprint, /legal/terms 200 HTML title Deck-It, js/css correct content types, missing.js 404, no placeholder; simulated prod (no dist) on port 8099 serves real index + JS; website login webpro and phone admin login OK. Throwaway server stopped."

test_plan:
  current_focus:
    - "Live website pages published (web/site copy)"
    - "Website server separated (own DB + JWT) mounted at /api/site"
    - "Website Stripe subscription"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

agent_communication:
    - agent: "main"
      message: "Website split into its own server + database. Creds in /app/memory/test_credentials.md (web accounts exist only in the website DB). Also regress phone API quickly: /api/auth/login admin (ADMIN_PASSWORD env), /api/auth/me, /api/builds. Don't complete Stripe payments."

    - agent: "testing"
      message: "Website split + Stripe backend tested via public URL (/app/backend_test.py): all checks in review request PASS (isolation, web me fields, builds CRUD, team, prices, admin users/promos web-only, payments plans/checkout/status/cancel/resume/portal, phone 404s, stripe webhook 400, /api/web/ 200 HTML). TEST_ data cleaned. No payment completed. Note: login endpoints take form-encoded data (OAuth2 form)."

    - agent: "testing"
      message: "DB-prefix deployment fix verified (public URL + localhost:8001): startup complete, no Unauthorized after last restart, no '_web\"' refs in web server.py; isolation holds (webpro 200 site / 401 phone, tokens not interchangeable, admin both, site admin users web-only); TEST_ build landed in test_database.web_builds not builds, deleted; team prices GET/PUT/restore OK; payments plans 999 usd month, webpay checkout -> checkout.stripe.com and txn in web_payment_transactions (not payment_transactions); phone login/me/builds OK; /api/web/ 200 HTML. Localhost checkout returns 400 Invalid return_url only because the return_url host is the public host (expected). One pending webpay checkout txn left in web_payment_transactions per run (no payment made)."

    - agent: "testing"
      message: "Live website web/site fix verified (preview URL, localhost:8001, simulated prod w/o dist on :8099). All 5 checks pass; no code modified."
