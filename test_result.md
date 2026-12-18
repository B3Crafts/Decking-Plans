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
user_problem_statement: "Create a desktop web app (separate project /app/web) that coexists with the Expo phone app, reusing the backend: JWT login, teams, saved builds, pricing, PDF blueprints. Web card checkout $9.99/month via Stripe + honor phone (RevenueCat) subscriptions. Admin tools on web."

backend:
  - task: "Stripe web subscription (payments.py)"
    implemented: true
    working: false
    file: "/app/backend/payments.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: false
          agent: "testing"
          comment: "Checkout/portal via public URL always 400 Invalid return_url (host mismatch behind ingress; works on localhost). See agent_communication."
        - working: "NA"
          agent: "main"
          comment: "FIXED check_return behind ingress (Origin/X-Forwarded-Host/Host). GET /api/payments/plans (999 usd month), GET /api/payments/subscription (auth), POST /api/payments/checkout {return_url} (auth; 403 guest, 409 fee_exempt or already active, 400 if return_url host not request host), GET /api/payments/status/{session_id}, POST /api/payments/cancel|resume (404 without web sub), POST /api/payments/portal {return_url}, POST /api/stripe/webhook (signature verified)."
  - task: "Phone subscription reporting + RevenueCat webhook"
    implemented: true
    working: "NA"
    file: "/app/backend/payments.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "POST /api/auth/mobile-subscription {active, expires_at} sets users.mobile_sub; /api/auth/me returns mobile_subscribed (false if expired) and web_subscribed. POST /api/revenuecat/webhook returns 503 when RC_WEBHOOK_AUTH unset, else 401 without the right Authorization."
  - task: "Website static serving at /api/web"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "GET /api/web/ and any /api/web/<route> return index.html (SPA fallback), /api/web/assets/* files served; path traversal outside dist blocked."

test_plan:
  current_focus:
    - "Stripe web subscription (payments.py)"
    - "Phone subscription reporting + RevenueCat webhook"
    - "Website static serving at /api/web"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

agent_communication:
    - agent: "main"
      message: "New backend endpoints for web payments + phone sub reporting. Creds in /app/memory/test_credentials.md (webpro exempt leader, webpay pending-payment leader, webguest). Existing auth/team/builds endpoints unchanged; quick regression of login, /auth/me, /builds CRUD for webpro welcome. Don't complete real Stripe checkouts; checking that a checkout_url is returned is enough. Reset webpay mobile_sub to inactive after tests."
    - agent: "testing"
      message: "Backend test (/app/backend_test.py). Via PUBLIC URL (https://mobile-sync-62--8wt5kscv.preview.emergentagent.com) POST /api/payments/checkout (and /payments/portal) with same-host return_url ALWAYS returns 400 'Invalid return_url' because check_return() compares urlparse(return_url).hostname to request.url.hostname, which behind the ingress is NOT the public host (tried public host, localhost, 127.0.0.1, backend; X-Forwarded-Host ignored). Against localhost:8001 with return_url http://localhost:8001/api/web/ everything works: webpay 200 checkout.stripe.com + session cs_test_..., status pending, webpro 409, webguest 403, evil.com 400, cancel/resume/portal 404, unknown status 404, webhook bogus 400. Fix: set WEB_APP_HOSTS env to public host and/or read host from X-Forwarded-Host/Host header (honor proxy). Everything else passes: plans 999/usd/month, subscription 200 & 401 w/o auth, mobile-subscription true/expired false/reset, web_subscribed false, RC webhook 503, /api/web/, /planner, /legal/terms, assets 200, traversal returns only index.html (no secrets), webpro regression (me fields, builds CRUD, team, team/prices) OK. Minor: missing /api/web/assets/<nonexistent> returns 200 index.html instead of 404."

## Website (React+Vite /api/web) UI test - testing agent
- All 12 flows PASS on desktop 1440x900 (login/error, planner live preview, colors, blueprint tabs/elevations/footing/order list/save/PDF iframe, saved search/edit/duplicate/delete, team toast+invite error, pricing save + materials-total/quote-toggle, calculators, account fee-exempt text, webpay->/subscribe->checkout.stripe.com, webguest restrictions, signup choices).
- Minor: Pricing.tsx: typing a price within first ~1s of opening page is wiped when listBuilds() resolves (useEffect resets drafts on [start]) -> saved empty prices. Test data cleaned (TEST_Henderson Deck deleted, price/markup cleared).
- Note: review testid input-width-ft is correct (DimInput appends -ft). Console: only expected 401 (wrong pw) and one 404.
