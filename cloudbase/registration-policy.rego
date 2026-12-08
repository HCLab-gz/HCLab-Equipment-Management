package authz.user

default allow := false

allow if {
  input.cloudbase.resource_type == "functions"
  input.cloudbase.entrypoint_type == "tcbopenapi"
  input.subject.auth_type == "anon"
  input.request.method == "POST"
  input.request.path == "/v1/functions/hclab-register"
}
