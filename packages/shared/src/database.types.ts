
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "application_status_history": {
                  Row: {
                    "application_id": string,"changed_by": string | null,"created_at": string,"from_status": Database["public"]['Enums']["application_status"] | null,"id": string,"note": string | null,"to_status": Database["public"]['Enums']["application_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"changed_by"?: string | null,"created_at"?: string,"from_status"?: Database["public"]['Enums']["application_status"] | null,"id"?: string,"note"?: string | null,"to_status": Database["public"]['Enums']["application_status"],"updated_at"?: string
                  }
                  Update: {
                    "application_id"?: string,"changed_by"?: string | null,"created_at"?: string,"from_status"?: Database["public"]['Enums']["application_status"] | null,"id"?: string,"note"?: string | null,"to_status"?: Database["public"]['Enums']["application_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_status_history_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id"]
    }
                  ]
                },"applications": {
                  Row: {
                    "answers": NonNullable<Json>,"applied_at": string,"candidate_id": string,"compatibility_score": number | null,"created_at": string,"id": string,"job_id": string,"profile_snapshot": NonNullable<Json>,"resume_snapshot_path": string | null,"status": Database["public"]['Enums']["application_status"],"typing_snapshot": Json | null,"updated_at": string,"withdrawn_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"applied_at"?: string,"candidate_id": string,"compatibility_score"?: number | null,"created_at"?: string,"id"?: string,"job_id": string,"profile_snapshot"?: NonNullable<Json>,"resume_snapshot_path"?: string | null,"status"?: Database["public"]['Enums']["application_status"],"typing_snapshot"?: Json | null,"updated_at"?: string,"withdrawn_at"?: string | null
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"applied_at"?: string,"candidate_id"?: string,"compatibility_score"?: number | null,"created_at"?: string,"id"?: string,"job_id"?: string,"profile_snapshot"?: NonNullable<Json>,"resume_snapshot_path"?: string | null,"status"?: Database["public"]['Enums']["application_status"],"typing_snapshot"?: Json | null,"updated_at"?: string,"withdrawn_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "applications_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "applications_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"id": string,"ip": unknown,"metadata": NonNullable<Json>,"target_id": string | null,"target_type": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"id"?: string,"ip"?: unknown,"metadata"?: NonNullable<Json>,"target_id"?: string | null,"target_type"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"id"?: string,"ip"?: unknown,"metadata"?: NonNullable<Json>,"target_id"?: string | null,"target_type"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"auth_email_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"purpose": string,"token_hash": string,"updated_at": string,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"id"?: string,"purpose": string,"token_hash": string,"updated_at"?: string,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"purpose"?: string,"token_hash"?: string,"updated_at"?: string,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "auth_email_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"candidate_profiles": {
                  Row: {
                    "availability": NonNullable<Json>,"best_typing_accuracy": number | null,"best_typing_wpm": number | null,"completeness": number,"created_at": string,"education": NonNullable<Json>,"headline": string | null,"id": string,"languages": NonNullable<Json>,"location_city": string | null,"location_country": string | null,"open_to_work": boolean,"phone": string | null,"preferred_shift": string | null,"process_experience": NonNullable<Json>,"resume_path": string | null,"salary_expectation_min": number | null,"skills": (string)[],"timezone": string | null,"tools": (string)[],"updated_at": string,"user_id": string,"workspace": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "availability"?: NonNullable<Json>,"best_typing_accuracy"?: number | null,"best_typing_wpm"?: number | null,"completeness"?: number,"created_at"?: string,"education"?: NonNullable<Json>,"headline"?: string | null,"id"?: string,"languages"?: NonNullable<Json>,"location_city"?: string | null,"location_country"?: string | null,"open_to_work"?: boolean,"phone"?: string | null,"preferred_shift"?: string | null,"process_experience"?: NonNullable<Json>,"resume_path"?: string | null,"salary_expectation_min"?: number | null,"skills"?: (string)[],"timezone"?: string | null,"tools"?: (string)[],"updated_at"?: string,"user_id": string,"workspace"?: NonNullable<Json>
                  }
                  Update: {
                    "availability"?: NonNullable<Json>,"best_typing_accuracy"?: number | null,"best_typing_wpm"?: number | null,"completeness"?: number,"created_at"?: string,"education"?: NonNullable<Json>,"headline"?: string | null,"id"?: string,"languages"?: NonNullable<Json>,"location_city"?: string | null,"location_country"?: string | null,"open_to_work"?: boolean,"phone"?: string | null,"preferred_shift"?: string | null,"process_experience"?: NonNullable<Json>,"resume_path"?: string | null,"salary_expectation_min"?: number | null,"skills"?: (string)[],"timezone"?: string | null,"tools"?: (string)[],"updated_at"?: string,"user_id"?: string,"workspace"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidate_profiles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"companies": {
                  Row: {
                    "created_at": string,"description": string | null,"hq_country": string | null,"id": string,"industries": (string)[],"logo_path": string | null,"name": string,"owner_id": string,"rating_avg": number,"rating_count": number,"size": string | null,"slug": string,"updated_at": string,"verification_status": Database["public"]['Enums']["verification_status"],"verified_at": string | null,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"hq_country"?: string | null,"id"?: string,"industries"?: (string)[],"logo_path"?: string | null,"name": string,"owner_id": string,"rating_avg"?: number,"rating_count"?: number,"size"?: string | null,"slug": string,"updated_at"?: string,"verification_status"?: Database["public"]['Enums']["verification_status"],"verified_at"?: string | null,"website"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"hq_country"?: string | null,"id"?: string,"industries"?: (string)[],"logo_path"?: string | null,"name"?: string,"owner_id"?: string,"rating_avg"?: number,"rating_count"?: number,"size"?: string | null,"slug"?: string,"updated_at"?: string,"verification_status"?: Database["public"]['Enums']["verification_status"],"verified_at"?: string | null,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "companies_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"company_invites": {
                  Row: {
                    "accepted_at": string | null,"company_id": string,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"member_role": Database["public"]['Enums']["member_role"],"token_hash": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"company_id": string,"created_at"?: string,"email": string,"expires_at": string,"id"?: string,"invited_by"?: string | null,"member_role"?: Database["public"]['Enums']["member_role"],"token_hash": string,"updated_at"?: string
                  }
                  Update: {
                    "accepted_at"?: string | null,"company_id"?: string,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"member_role"?: Database["public"]['Enums']["member_role"],"token_hash"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_invites_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_invites_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"company_members": {
                  Row: {
                    "company_id": string,"created_at": string,"id": string,"member_role": Database["public"]['Enums']["member_role"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"id"?: string,"member_role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"id"?: string,"member_role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_members_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"company_verifications": {
                  Row: {
                    "company_id": string,"created_at": string,"decision_reason": string | null,"documents": NonNullable<Json>,"id": string,"reviewed_at": string | null,"reviewer_id": string | null,"risk_signals": NonNullable<Json>,"status": Database["public"]['Enums']["verification_status"],"submitted_at": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"decision_reason"?: string | null,"documents"?: NonNullable<Json>,"id"?: string,"reviewed_at"?: string | null,"reviewer_id"?: string | null,"risk_signals"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["verification_status"],"submitted_at"?: string,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"decision_reason"?: string | null,"documents"?: NonNullable<Json>,"id"?: string,"reviewed_at"?: string | null,"reviewer_id"?: string | null,"risk_signals"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["verification_status"],"submitted_at"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_verifications_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_verifications_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "application_id": string,"candidate_id": string,"company_id": string,"created_at": string,"id": string,"last_message_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"candidate_id": string,"company_id": string,"created_at"?: string,"id"?: string,"last_message_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "application_id"?: string,"candidate_id"?: string,"company_id"?: string,"created_at"?: string,"id"?: string,"last_message_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_application_id_fkey"
      columns: ["application_id"]
isOneToOne: true
      referencedRelation: "applications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"data_requests": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"file_path": string | null,"id": string,"requested_at": string,"status": Database["public"]['Enums']["data_request_status"],"type": Database["public"]['Enums']["data_request_type"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"file_path"?: string | null,"id"?: string,"requested_at"?: string,"status"?: Database["public"]['Enums']["data_request_status"],"type": Database["public"]['Enums']["data_request_type"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"file_path"?: string | null,"id"?: string,"requested_at"?: string,"status"?: Database["public"]['Enums']["data_request_status"],"type"?: Database["public"]['Enums']["data_request_type"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "data_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"employer_notes": {
                  Row: {
                    "application_id": string,"author_id": string | null,"body": string,"created_at": string,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"author_id"?: string | null,"body": string,"created_at"?: string,"id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "application_id"?: string,"author_id"?: string | null,"body"?: string,"created_at"?: string,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "employer_notes_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employer_notes_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "benefits": (string)[],"closed_at": string | null,"company_id": string,"created_at": string,"created_by": string | null,"currency": string,"description": string | null,"experience_level": Database["public"]['Enums']["experience_level"],"expires_at": string | null,"id": string,"min_typing_wpm": number | null,"pay_period": string,"process_type": Database["public"]['Enums']["process_type"],"published_at": string | null,"required_languages": NonNullable<Json>,"requirements": (string)[],"responsibilities": (string)[],"salary_max": number | null,"salary_min": number | null,"schedule_type": string | null,"screening_questions": NonNullable<Json>,"search": unknown,"shift_end": string | null,"shift_label": string | null,"shift_start": string | null,"slug": string,"status": Database["public"]['Enums']["job_status"],"takedown_reason": string | null,"timezone": string | null,"title": string,"tools": (string)[],"updated_at": string,"work_mode": Database["public"]['Enums']["work_mode"],"workspace_requirements": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "benefits"?: (string)[],"closed_at"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string | null,"experience_level"?: Database["public"]['Enums']["experience_level"],"expires_at"?: string | null,"id"?: string,"min_typing_wpm"?: number | null,"pay_period"?: string,"process_type": Database["public"]['Enums']["process_type"],"published_at"?: string | null,"required_languages"?: NonNullable<Json>,"requirements"?: (string)[],"responsibilities"?: (string)[],"salary_max"?: number | null,"salary_min"?: number | null,"schedule_type"?: string | null,"screening_questions"?: NonNullable<Json>,"search"?: unknown,"shift_end"?: string | null,"shift_label"?: string | null,"shift_start"?: string | null,"slug": string,"status"?: Database["public"]['Enums']["job_status"],"takedown_reason"?: string | null,"timezone"?: string | null,"title": string,"tools"?: (string)[],"updated_at"?: string,"work_mode": Database["public"]['Enums']["work_mode"],"workspace_requirements"?: NonNullable<Json>
                  }
                  Update: {
                    "benefits"?: (string)[],"closed_at"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string | null,"experience_level"?: Database["public"]['Enums']["experience_level"],"expires_at"?: string | null,"id"?: string,"min_typing_wpm"?: number | null,"pay_period"?: string,"process_type"?: Database["public"]['Enums']["process_type"],"published_at"?: string | null,"required_languages"?: NonNullable<Json>,"requirements"?: (string)[],"responsibilities"?: (string)[],"salary_max"?: number | null,"salary_min"?: number | null,"schedule_type"?: string | null,"screening_questions"?: NonNullable<Json>,"search"?: unknown,"shift_end"?: string | null,"shift_label"?: string | null,"shift_start"?: string | null,"slug"?: string,"status"?: Database["public"]['Enums']["job_status"],"takedown_reason"?: string | null,"timezone"?: string | null,"title"?: string,"tools"?: (string)[],"updated_at"?: string,"work_mode"?: Database["public"]['Enums']["work_mode"],"workspace_requirements"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "jobs_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "jobs_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"login_attempts": {
                  Row: {
                    "created_at": string,"email_hash": string,"id": string,"ip": unknown,"success": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email_hash": string,"id"?: string,"ip"?: unknown,"success": boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email_hash"?: string,"id"?: string,"ip"?: unknown,"success"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"messages": {
                  Row: {
                    "attachment_path": string | null,"body": string,"conversation_id": string,"created_at": string,"id": string,"read_at": string | null,"sender_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_path"?: string | null,"body": string,"conversation_id": string,"created_at"?: string,"id"?: string,"read_at"?: string | null,"sender_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "attachment_path"?: string | null,"body"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"read_at"?: string | null,"sender_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"mfa_recovery_codes": {
                  Row: {
                    "code_hash": string,"created_at": string,"id": string,"updated_at": string,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_hash": string,"created_at"?: string,"id"?: string,"updated_at"?: string,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "code_hash"?: string,"created_at"?: string,"id"?: string,"updated_at"?: string,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mfa_recovery_codes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_preferences": {
                  Row: {
                    "created_at": string,"email": boolean,"event_type": string,"id": string,"in_app": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: boolean,"event_type": string,"id"?: string,"in_app"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"email"?: boolean,"event_type"?: string,"id"?: string,"in_app"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_preferences_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"id": string,"payload": NonNullable<Json>,"read_at": string | null,"type": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"read_at"?: string | null,"type": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"read_at"?: string | null,"type"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"email_verified_at": string | null,"failed_login_count": number,"full_name": string,"id": string,"last_login_at": string | null,"locked_until": string | null,"privacy_consented_at": string | null,"role": Database["public"]['Enums']["user_role"],"status": Database["public"]['Enums']["account_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"email_verified_at"?: string | null,"failed_login_count"?: number,"full_name"?: string,"id": string,"last_login_at"?: string | null,"locked_until"?: string | null,"privacy_consented_at"?: string | null,"role"?: Database["public"]['Enums']["user_role"],"status"?: Database["public"]['Enums']["account_status"],"updated_at"?: string
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"email_verified_at"?: string | null,"failed_login_count"?: number,"full_name"?: string,"id"?: string,"last_login_at"?: string | null,"locked_until"?: string | null,"privacy_consented_at"?: string | null,"role"?: Database["public"]['Enums']["user_role"],"status"?: Database["public"]['Enums']["account_status"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reports": {
                  Row: {
                    "created_at": string,"details": string | null,"id": string,"reason": string,"reporter_id": string | null,"resolution_note": string | null,"resolved_by": string | null,"sla_due_at": string,"status": Database["public"]['Enums']["report_status"],"target_id": string,"target_type": Database["public"]['Enums']["report_target_type"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason": string,"reporter_id"?: string | null,"resolution_note"?: string | null,"resolved_by"?: string | null,"sla_due_at": string,"status"?: Database["public"]['Enums']["report_status"],"target_id": string,"target_type": Database["public"]['Enums']["report_target_type"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason"?: string,"reporter_id"?: string | null,"resolution_note"?: string | null,"resolved_by"?: string | null,"sla_due_at"?: string,"status"?: Database["public"]['Enums']["report_status"],"target_id"?: string,"target_type"?: Database["public"]['Enums']["report_target_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reviews": {
                  Row: {
                    "application_id": string,"candidate_id": string,"comment": string | null,"company_id": string,"created_at": string,"id": string,"management": number,"payment_reliability": number,"status": Database["public"]['Enums']["review_status"],"training": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"candidate_id": string,"comment"?: string | null,"company_id": string,"created_at"?: string,"id"?: string,"management": number,"payment_reliability": number,"status"?: Database["public"]['Enums']["review_status"],"training": number,"updated_at"?: string
                  }
                  Update: {
                    "application_id"?: string,"candidate_id"?: string,"comment"?: string | null,"company_id"?: string,"created_at"?: string,"id"?: string,"management"?: number,"payment_reliability"?: number,"status"?: Database["public"]['Enums']["review_status"],"training"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_application_id_fkey"
      columns: ["application_id"]
isOneToOne: true
      referencedRelation: "applications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_jobs": {
                  Row: {
                    "created_at": string,"id": string,"job_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"job_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"job_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_jobs_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_jobs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_searches": {
                  Row: {
                    "alert_frequency": Database["public"]['Enums']["alert_frequency"],"created_at": string,"filters": NonNullable<Json>,"id": string,"last_sent_at": string | null,"name": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alert_frequency"?: Database["public"]['Enums']["alert_frequency"],"created_at"?: string,"filters"?: NonNullable<Json>,"id"?: string,"last_sent_at"?: string | null,"name": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "alert_frequency"?: Database["public"]['Enums']["alert_frequency"],"created_at"?: string,"filters"?: NonNullable<Json>,"id"?: string,"last_sent_at"?: string | null,"name"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_searches_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"typing_attempts": {
                  Row: {
                    "accuracy": number | null,"created_at": string,"id": string,"nonce": string,"started_at": string,"submitted_at": string | null,"text_id": string,"updated_at": string,"user_id": string,"valid": boolean,"wpm": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy"?: number | null,"created_at"?: string,"id"?: string,"nonce": string,"started_at"?: string,"submitted_at"?: string | null,"text_id": string,"updated_at"?: string,"user_id": string,"valid"?: boolean,"wpm"?: number | null
                  }
                  Update: {
                    "accuracy"?: number | null,"created_at"?: string,"id"?: string,"nonce"?: string,"started_at"?: string,"submitted_at"?: string | null,"text_id"?: string,"updated_at"?: string,"user_id"?: string,"valid"?: boolean,"wpm"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "typing_attempts_text_id_fkey"
      columns: ["text_id"]
isOneToOne: false
      referencedRelation: "typing_texts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "typing_attempts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"typing_texts": {
                  Row: {
                    "created_at": string,"difficulty": string,"id": string,"language": string,"text": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"difficulty"?: string,"id"?: string,"language"?: string,"text": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"difficulty"?: string,"id"?: string,"language"?: string,"text"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "auth_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["user_role"]
                           },
"can_access_conversation_files":
{ Args: { "p_conversation_id": string }; Returns: boolean
                           },
"can_apply":
{ Args: { "p_job_id": string }; Returns: boolean
                           },
"can_manage_company_files":
{ Args: { "p_company_id": string }; Returns: boolean
                           },
"can_review":
{ Args: { "p_application_id": string,"p_company_id": string }; Returns: boolean
                           },
"has_applied_to_job":
{ Args: { "p_job_id": string }; Returns: boolean
                           },
"is_active_user":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_applicant_of_my_company":
{ Args: { "p_candidate_id": string }; Returns: boolean
                           },
"is_application_employer":
{ Args: { "p_application_id": string,"p_roles"?: (Database["public"]['Enums']["member_role"])[] }; Returns: boolean
                           },
"is_application_party":
{ Args: { "p_application_id": string }; Returns: boolean
                           },
"is_company_member":
{ Args: { "p_company_id": string,"p_roles"?: (Database["public"]['Enums']["member_role"])[] }; Returns: boolean
                           },
"is_company_owner_text":
{ Args: { "p_company_id": string }; Returns: boolean
                           },
"is_company_verified":
{ Args: { "p_company_id": string }; Returns: boolean
                           },
"is_conversation_party":
{ Args: { "p_conversation_id": string }; Returns: boolean
                           },
"is_job_member":
{ Args: { "p_job_id": string,"p_roles"?: (Database["public"]['Enums']["member_role"])[] }; Returns: boolean
                           },
"refresh_company_rating":
{ Args: { "p_company_id": string }; Returns: undefined
                           },
"shares_conversation_with":
{ Args: { "p_user_id": string }; Returns: boolean
                           }
          }
          Enums: {
            "account_status": "active"|"suspended"|"pending_deletion","alert_frequency": "instant"|"daily"|"weekly"|"off","application_status": "applied"|"under_review"|"assessment"|"interview"|"offer"|"hired"|"rejected"|"withdrawn","data_request_status": "pending"|"processing"|"completed"|"failed"|"cancelled","data_request_type": "export"|"delete","experience_level": "entry"|"1_2_years"|"3_plus","job_status": "draft"|"published"|"paused"|"closed"|"archived","member_role": "owner"|"recruiter"|"viewer","process_type": "voice"|"non_voice"|"tech_support"|"data_entry"|"content_moderation"|"healthcare_bpo"|"finance_bpo"|"customer_service"|"other","proficiency": "A1"|"A2"|"B1"|"B2"|"C1"|"C2"|"native","report_status": "open"|"in_review"|"resolved"|"dismissed","report_target_type": "job"|"company"|"user"|"review"|"message","review_status": "published"|"hidden"|"removed","user_role": "candidate"|"employer"|"admin","verification_status": "unverified"|"pending"|"verified"|"rejected","work_mode": "voice"|"non_voice"|"blended"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "account_status": ["active", "suspended", "pending_deletion"],"alert_frequency": ["instant", "daily", "weekly", "off"],"application_status": ["applied", "under_review", "assessment", "interview", "offer", "hired", "rejected", "withdrawn"],"data_request_status": ["pending", "processing", "completed", "failed", "cancelled"],"data_request_type": ["export", "delete"],"experience_level": ["entry", "1_2_years", "3_plus"],"job_status": ["draft", "published", "paused", "closed", "archived"],"member_role": ["owner", "recruiter", "viewer"],"process_type": ["voice", "non_voice", "tech_support", "data_entry", "content_moderation", "healthcare_bpo", "finance_bpo", "customer_service", "other"],"proficiency": ["A1", "A2", "B1", "B2", "C1", "C2", "native"],"report_status": ["open", "in_review", "resolved", "dismissed"],"report_target_type": ["job", "company", "user", "review", "message"],"review_status": ["published", "hidden", "removed"],"user_role": ["candidate", "employer", "admin"],"verification_status": ["unverified", "pending", "verified", "rejected"],"work_mode": ["voice", "non_voice", "blended"]
          }
        }
} as const
