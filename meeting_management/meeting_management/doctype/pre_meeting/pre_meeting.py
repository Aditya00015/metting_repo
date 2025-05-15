# Copyright (c) 2025, Finbyz Tech PVT LTD and contributors
# For license information, please see license.txt

import frappe
from frappe import msgprint, db, _
from frappe.model.document import Document
from frappe.utils import get_datetime, nowdate , now_datetime
from frappe.desk.form.load import get_attachments


class PreMeeting(Document):
    def validate(self):
        self.add_date()
        self.update_meeting_schedule()
        self.remove_spaces_from_Reference()


    def update_meeting_schedule(self):
        
        if self.meeting_schedule:
            meeting_schedule = frappe.get_doc("Meeting Schedule", self.meeting_schedule)
            if not meeting_schedule.pre_meeting:
                meeting_schedule.pre_meeting = self.name
                meeting_schedule.save(ignore_permissions=True)
                frappe.db.commit()

    def remove_spaces_from_Reference(self):
        if self.reference_name:
            self.reference_name = self.reference_name.strip()

    def after_insert(self):
        """Ensure attachments are copied only after the document is fully inserted."""
        if self.meeting_schedule:
            self.copy_attachments()

    def copy_attachments(self):
        """Fetch and attach files from Meeting Schedule to Meeting"""
        if not self.meeting_schedule:
            frappe.throw("Meeting Schedule is not linked, cannot copy attachments.")

        attachments = get_attachments("Meeting Schedule", self.meeting_schedule)

        for attachment in attachments:
            new_file = frappe.get_doc(
                {
                    "doctype": "File",
                    "file_url": attachment.file_url,
                    "file_name": attachment.file_name,
                    "attached_to_doctype": "Pre Meeting",
                    "attached_to_name": self.name,  
                }
            )
            new_file.insert(ignore_permissions=True)


    def check_meeting_date(self):
        current_datetime = now_datetime()

        if self.meeting_from and self.meeting_to:
            meeting_from = get_datetime(self.meeting_from)
            meeting_to = get_datetime(self.meeting_to)

            # Check chronological order
            if meeting_from >= meeting_to:
                frappe.throw(_("Meeting To DateTime must be after Meeting From DateTime"))

            # Check for past dates
            if meeting_from < current_datetime:
                frappe.throw(_("Meeting From DateTime cannot be in the past"))

            if meeting_to < current_datetime:
                frappe.throw(_("Meeting To DateTime cannot be in the past"))

    def add_date(self):
        """Automatically update Meeting Agendas with the extracted date from meeting_from."""
        if self.meeting_from:
            meeting_date = get_datetime(self.meeting_from).date()

            existing_agendas = {
                agenda.meeting_agenda for agenda in self.meeting_agendas if agenda.date
            }

            for agenda in self.meeting_agendas:
                if not agenda.date and agenda.meeting_agenda not in existing_agendas:
                    agenda.date = meeting_date




@frappe.whitelist()
def sync_meeting_discussion(docname):
    # Get shared users
    shared_users = frappe.get_all(
        "DocShare",
        filters={"share_doctype": "Pre Meeting", "share_name": docname},
        pluck="user"
    )

    # Get full names
    shared_user_names = []
    for user in shared_users:
        user_doc = frappe.get_doc("User", user)
        full_name = user_doc.full_name or f"{user_doc.first_name or ''} {user_doc.last_name or ''}".strip() or user
        shared_user_names.append(full_name)

    # Get PreMeeting document
    doc = frappe.get_doc("Pre Meeting", docname)

    for row in doc.meeting_agendas:
        # Build a map of existing user notes
        existing_lines = (row.discussion or "").split('\n')
        user_note_map = {}

        for line in existing_lines:
            if ":-" in line:
                user, _, text = line.partition(":-")
                user = user.strip()
                text = text.strip()
                user_note_map[user] = text

        # Build new discussion content for only current shared users
        new_lines = []
        for user in shared_user_names:
            comment = user_note_map.get(user, "")
            new_lines.append(f"{user} :-{(' ' + comment) if comment else ''}")

        # Update row and save directly
        row.db_set("discussion", '\n'.join(new_lines), update_modified=False)
        
    frappe.db.commit()
    return "Discussion synced"
