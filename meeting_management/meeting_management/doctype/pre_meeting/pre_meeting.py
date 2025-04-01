# Copyright (c) 2025, Finbyz Tech PVT LTD and contributors
# For license information, please see license.txt

import frappe
from frappe import msgprint, db, _
from frappe.model.document import Document
from frappe.utils import get_datetime, nowdate
from frappe.desk.form.load import get_attachments


class PreMeeting(Document):
    def validate(self):
        self.add_date()
        self.check_meeting_date()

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
        if self.meeting_from and self.meeting_to:
            if self.meeting_from > self.meeting_to:
                frappe.throw(_("Meeting To Date must be after Meeting From Date"))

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


    