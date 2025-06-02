# Copyright (c) 2023, Finbyz Tech PVT LTD and contributors
# For license information, please see license.txt


from __future__ import unicode_literals
import frappe
from frappe.model.document import Document
from datetime import datetime, time, timedelta 

from frappe import msgprint, db, _
import json
from frappe.utils import cint, getdate, get_fullname, get_url_to_form, now_datetime, get_datetime

# from erpnext.accounts.party import get_party_details
from meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule import (
    get_party_details,
)

from frappe.contacts.doctype.address.address import (
    get_address_display,
    get_default_address,
)

from email.utils import COMMASPACE, formatdate
from email import encoders
from frappe.email.smtp import SMTPServer
import smtplib
from frappe.utils.user import get_user_fullname
import re
from email.mime.multipart import MIMEMultipart
from email.mime.base import MIMEBase
from email.mime.text import MIMEText
from email import encoders
from frappe.email.smtp import SMTPServer
import smtplib
from frappe.utils import get_datetime, nowdate , nowtime
from frappe.utils.password import get_decrypted_password
from frappe.email.doctype.email_account.email_account import EmailAccount
from frappe.desk.form.load import get_attachments
from drive.api.files import create_folder
from frappe.utils import get_time ,get_url
from datetime import time


class Meeting(Document):

    def onload(self):
        from frappe.contacts.doctype.address.address import get_address_display

        if self.meeting_address:
            addr_doc = frappe.get_doc("Address", self.meeting_address)
            address_title = addr_doc.address_title + '-' + addr_doc.address_type
            self.set_onload("addr_list", [{
                "name": addr_doc.name,
                "address_title":address_title,
                "display": get_address_display(addr_doc.as_dict())
            }])
        else:
            self.set_onload("addr_list", [])


    def validate(self):
        self.set_meeting_company_participate_names()
        self.add_date()
        self.set_email_content()
        self.update_meetingid_agenda()
        self.check_content_writer()
        self.set_employee_from_meeting_arranger()
        self.remove_spaces_from_Reference()
        self.check_meeting_rescheduled()
        self.check_duplicate_representatives()
        self.create_drive_folder()
        self.check_meeting_datetime()
        # self.remove_contact_by_and_date()

    @frappe.whitelist()
    def share_task_with_user(self):
        frappe.db.delete("DocShare", {
            "share_doctype": self.doctype,
            "share_name": self.name
        })

        if self.content_writer:
            frappe.share.add(
                self.doctype,
                self.name,
                self.content_writer,
                write=1,
                share=1,
            )

    def remove_contact_by_and_date(self):
        if self.workflow_state == "Start Meeting":
            if self.contact_by or self.contact_date or self.next_meeting_from or self.next_meeting_to:
                frappe.db.set_value(
                    "Meeting",
                    self.name,
                    {
                        "contact_by": None,
                        "contact_date": None,
                        "next_meeting_from": None,
                        "next_meeting_to": None
                    }
                )
    def check_meeting_datetime(self):
        if self.flags.get("ignore_reschedule_check"):
            return

        if self.workflow_state == "Start Meeting" and self.contact_by and self.contact_date:
            frappe.throw(f"A rescheduled meeting has already been created. Please check the Meeting Schedule {self.meeting_schedule} and start the meeting from there.")


    def create_drive_folder(self):
        # Safely get the Drive Team
        meeting_team_name = frappe.db.get_value("Drive Team", {"title": "Meeting Management"}, "name")
        if not meeting_team_name:
            frappe.logger().warning("Drive Team 'Meeting Management' not found. Skipping folder creation.")
            return

        # Safely get the parent 'Meeting' folder
        meeting_folder_name = frappe.db.get_value(
            "Drive File",
            {
                "title": "Meeting",
                "team": meeting_team_name,
                "is_group": 1,
                "is_active": 1
            },
            "name"
        )
        if not meeting_folder_name:
            frappe.logger().warning("Drive File 'Meeting' folder not found. Skipping folder creation.")
            return

        team = meeting_team_name
        meeting_id = self.name
        parent_id = meeting_folder_name

        # Check if folder already exists
        existing_folder = frappe.db.exists(
            "Drive File",
            {
                "team": team,
                "title": meeting_id,
                "is_group": 1,
                "parent_entity": parent_id,
                "is_active": 1,
            }
        )

        if existing_folder:
            frappe.logger().info(f"Drive folder already exists for Meeting: {meeting_id}")
            return

        try:
            # Create folder using drive API
            create_folder(team, meeting_id, personal=False, parent=parent_id)
            frappe.logger().info(f"Drive folder created for Meeting: {meeting_id}")
        except Exception:
            frappe.log_error(frappe.get_traceback(), f"Failed to create Drive folder for Meeting {meeting_id}")


    
    def check_duplicate_representatives(self):
        seen = set()
        for row in self.meeting_company_representative:
            if row.participate in seen:
                frappe.throw(_("Participate '{0}' is already added in Company Representative").format(row.participate))
            seen.add(row.participate)
        
        for row in self.meeting_party_representative:
            if row.contact in seen:
                frappe.throw(_("Contact '{0}' is already added in Party Representative").format(row.contact))
            seen.add(row.contact)
        

    def on_update(self):
        """Ensure attachments are copied only after the document is fully inserted."""
        if self.meeting_schedule:
            self.copy_attachments()
            self.update_meeting_schedule()
    
    def remove_spaces_from_Reference(self):
        if self.reference_name:
            self.reference_name = self.reference_name.strip()
    
    def set_employee_from_meeting_arranger(self):
        if self.meeting_arranged_by:
            meeting_arranged_by = frappe.get_value(
                "Employee", {"user_id": self.meeting_arranged_by }, ["name"]
            )
            self.employee = meeting_arranged_by
            

    def set_meeting_company_participate_names(self):
        for row in self.meeting_company_representative:
            if row.participate:
                if row.participate_type == "Employee":
                    employee = frappe.get_doc("Employee", row.participate)
                    row.participate_name = employee.employee_name
                elif row.participate_type == "Meeting Participant":
                    participant = frappe.get_doc("Meeting Participant", row.participate)
                    row.participate_name = participant.participate_name

    def copy_attachments(self):
        """Fetch and attach files from Meeting Schedule to Meeting without duplication"""
        if not self.meeting_schedule:
            frappe.throw("Meeting Schedule is not linked, cannot copy attachments.")

        existing_files = frappe.get_all(
            "File",
            filters={"attached_to_doctype": "Meeting", "attached_to_name": self.name},
            fields=["file_url"],
        )
        existing_file_urls = {file["file_url"] for file in existing_files}

        attachments = get_attachments("Meeting Schedule", self.meeting_schedule)

        for attachment in attachments:
            if attachment.file_url not in existing_file_urls:
                new_file = frappe.get_doc(
                    {
                        "doctype": "File",
                        "file_url": attachment.file_url,
                        "file_name": attachment.file_name,
                        "attached_to_doctype": "Meeting",
                        "attached_to_name": self.name,
                    }
                )
                new_file.insert(ignore_permissions=True)

    def update_meetingid_agenda(self):
        if self.meeting_id:
            data = frappe.get_doc("Meeting", self.meeting_id)

            updated = False

            for row in data.actionables:
                if row.meeting_agenda == self.meeting_agenda:
                    row.meeting_id = self.name
                    updated = True

            if updated:
                data.save()
                frappe.db.commit()

    def check_content_writer(self):
        if self.workflow_state == "Approval Pending" and not self.content_writer:
            frappe.throw(_("Please select a Content Writer"))

    def check_meeting_rescheduled(self):
        previous_state = frappe.db.get_value(self.doctype, self.name, "workflow_state")

        if self.workflow_state == "Meeting Rescheduled" and previous_state != "Meeting Rescheduled":
            required_fields = {
                "Contact By": self.contact_by,
                "Contact Date": self.contact_date,
                "Next Meeting From": self.next_meeting_from,
                "Next Meeting To": self.next_meeting_to
            }

            for label, value in required_fields.items():
                if not value:
                    frappe.throw(_(f"Please fill '{label}' before rescheduling the meeting."))

            # Combine contact_date with meeting time fields
            scheduled_from_dt = datetime.strptime(f"{self.contact_date} {self.next_meeting_from}", "%Y-%m-%d %H:%M:%S")
            scheduled_to_dt = datetime.strptime(f"{self.contact_date} {self.next_meeting_to}", "%Y-%m-%d %H:%M:%S")

            # Create Meeting Schedule entry
            schedule = frappe.new_doc("Meeting Schedule")
            schedule.meeting_id = self.name
            schedule.meeting_schedule_agenda = self.meeting_agenda
            schedule.party_type = self.party_type
            schedule.party = self.party
            schedule.contact_person_name = self.contact
            schedule.contact = self.contact_person
            schedule.email_id = self.email_id
            schedule.mobile_no = self.mobile_no
            schedule.meeting_type = self.meeting_type
            schedule.virtual_id = self.virtual_id
            schedule.meeting_source = self.meeting_source
            schedule.company = self.company
            schedule.meeting_location = self.meeting_location
            schedule.organisation = self.organisation
            schedule.meeting_address = self.meeting_address
            schedule.meeting_arranged_by = self.contact_by
            schedule.scheduled_from = scheduled_from_dt
            schedule.scheduled_to = scheduled_to_dt

            # Add agendas
            for agenda in self.get("actionables"):
                schedule.append("meeting_agendas", {
                    "meeting_agenda": agenda.meeting_agenda,
                    "date": agenda.date
                })

            schedule.save()
            self.meeting_schedule = schedule.name
            frappe.db.commit()
            frappe.msgprint(_("Meeting Reschedule Created Successfully."))

    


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
        if self.meeting_from:
            meeting_date = get_datetime(self.meeting_from).date()

            existing_agendas = {
                agenda.meeting_agenda for agenda in self.actionables if agenda.date
            }

            for agenda in self.actionables:
                if not agenda.date and agenda.meeting_agenda not in existing_agendas:
                    agenda.date = meeting_date

    # def set_email_content(self):
    #     """Fetches email template and replaces placeholders with actual values."""
    #     if not self.email_template:
    #         return

    #     try:
    #         template = frappe.get_doc("Email Template", self.email_template)
    #         email_content = template.response or ""

    #         # Helper function to safely format dates
    #         def format_date(value, format="%Y-%m-%d %H:%M:%S"):
    #             if isinstance(value, str):
    #                 value = getdate(value)  # Convert string to datetime object
    #             return value.strftime(format) if value else ""

    #         replacements = {
    #             "{{ meeting_from }}": format_date(self.meeting_from),
    #             "{{ meeting_to }}": format_date(self.meeting_to),
    #             "{{ contact_date }}": format_date(self.contact_date, "%Y-%m-%d"),
    #             "{{ contact_person }}": self.contact_person or "",
    #             "{{ address_display }}": (
    #                 get_address_message(self.meeting_address)
    #                 if self.meeting_address
    #                 else "No address details available."
    #             ),
    #             "{{ discussion }}": self.discussion or "",
    #             "{{ organisation }}": self.organisation or self.contact or "",
    #             "{{ representative.participate_name }}": get_representative_names(
    #                 self.meeting_company_representative, "participate_name"
    #             ),
    #             "{{ representative.full_name }}": get_representative_names(
    #                 self.meeting_party_representative, "full_name"
    #             ),
    #         }

    #         # Replace placeholders in the email content
    #         for placeholder, value in replacements.items():
    #             email_content = email_content.replace(placeholder, value)

    #         # Remove any remaining Jinja placeholders
    #         email_content = re.sub(r"{{.*?}}", "", email_content)
    #         email_content = re.sub(r"{%.*?for.*?%}", "", email_content)
    #         email_content = re.sub(r"{%.*?endfor.*?%}", "", email_content)

    #         self.email_content = email_content

    #     except frappe.DoesNotExistError:
    #         frappe.throw(f"Email Template '{self.email_template}' not found.")
    #     except Exception as e:
    #         frappe.log_error(frappe.get_traceback(), "Meeting: set_email_content")
    #         frappe.throw("An error occurred while setting the email content.")

 
  


    def set_email_content(self):
        """Fetches email template and replaces placeholders with actual values."""
        if not self.email_template:
            return

        try:
            template = frappe.get_doc("Email Template", self.email_template)
            email_content = template.response_html or ""

            meeting_arranged_by = frappe.db.get_value("User", {"email": self.meeting_arranged_by}, "full_name")

            replacements = {
                "{{ meeting_fromtotime }}": format_meeting_fromtotime(self.meeting_from, self.meeting_to),
                "{{ next_meeting_fromtotime }}": format_next_meeting_fromtotime(
                    self.contact_date, self.next_meeting_from, self.next_meeting_to
                ),
                "{{ meeting_to }}": format_datetime_safe(self.meeting_to),
                "{{ contact_person }}": self.contact_person or "",
                "{{ address_display }}": (
                        get_address_message(self.meeting_address)
                        if self.meeting_type == "Physical"
                        else self.virtual_id
                        if self.meeting_type == "Virtual"
                        else ""
                        if self.meeting_type == "Telephonic"
                        else ""
                    ),
                "{{ meeting_arranged_by }}": meeting_arranged_by or "",
                "{{ meeting_type }}": self.meeting_type or "",
                "{{ discussion }}": self.discussion or "",
                "{{ meeting_agenda }}": self.meeting_agenda or "",
                "{{ organisation }}": self.organisation or self.contact or "",
                "{{ contact_date }}": format_date_safe(self.contact_date),
                "{{ next_meeting_from }}": format_time_safe(self.next_meeting_from),
                "{{ next_meeting_to }}": format_time_safe(self.next_meeting_to),
                "{{ representative.participate_name }}": get_representative_names(
                    self.meeting_company_representative, "participate_name"
                ),
                "{{ representative.full_name }}": get_representative_names(
                    self.meeting_party_representative, "full_name"
                ),
                "{{ mom_table_html }}": self.build_mom_table_html()
            }

            for placeholder, value in replacements.items():
                email_content = email_content.replace(placeholder, value)

            email_content = re.sub(r"{{[^{}]*}}", "", email_content)
            email_content = re.sub(r"{%[^{}]*%}", "", email_content)

            self.email_content = email_content

        except frappe.DoesNotExistError:
            frappe.throw(f"Email Template '{self.email_template}' not found.")
        except Exception:
            frappe.log_error(frappe.get_traceback(), "Meeting: set_email_content")
            frappe.throw("An error occurred while setting the email content.")



    


    def build_mom_table_html(self):
        if not self.actionables:
            return "<p>No MOM entries available.</p>"

        table_html = """
            <table style="border-collapse: collapse; width: 100%;" border="1" cellpadding="6" cellspacing="0">
                <thead>
                    <tr style="background-color: #f2f2f2;">
                        <th>Sr. No</th>
                        <th>Agenda</th>
                        <th>Discussed Points</th>
                        <th>Conclusion</th>
                        <th>Date</th>
                    </tr>
                </thead>
                <tbody>
        """

        for idx, row in enumerate(self.actionables, start=1):
            table_html += f"""
                <tr>
                    <td>{idx}</td>
                    <td>{row.meeting_agenda or ''}</td>
                    <td>{row.actionable or ''}</td>
                    <td>{row.conclusion or ''}</td>
                    <td>{row.date or ''}</td>
                </tr>
            """

        table_html += "</tbody></table>"
        return table_html

    def update_meeting_schedule(self):
        if self.meeting_schedule:
            data = frappe.get_doc("Meeting Schedule", self.meeting_schedule)
            if self.workflow_state == "Start Meeting":
                data.workflow_state = "Start Meeting"
            elif self.workflow_state == "Meeting End":
                data.workflow_state = "Meeting End"

            data.save(ignore_permissions=True)
            frappe.db.commit()

    def on_submit(self):
        user_name = frappe.db.get_value(
            "Employee", {"user_id": frappe.session.user}, "employee_name"
        )
        url = get_url_to_form("Meeting", self.name)
        if user_name:
            discussed = (
                "<strong><a href="
                + url
                + ">"
                + self.name
                + "</a>: </strong>"
                + user_name
                + " Met "
                + str(self.contact_person)
                + " On "
                + self.meeting_from
                + "<br>"
                + self.discussion.replace("\n", "<br>")
            )
        else:
            discussed = (
                "<strong><a href="
                + url
                + ">"
                + self.name
                + "</a>: </strong>"
                + frappe.session.user
                + " Met "
                + str(self.contact_person)
                + " On "
                + self.meeting_from
                + "<br>"
                + self.discussion.replace("\n", "<br>")
            )

        cm = frappe.new_doc("Comment")
        cm.subject = self.name
        cm.comment_type = "Comment"
        cm.content = discussed
        cm.reference_doctype = self.party_type
        cm.reference_name = self.party
        cm.comment_email = frappe.session.user
        cm.comment_by = user_name
        cm.save(ignore_permissions=True)
        if self.party_type == "Lead":
            target_lead = frappe.get_doc("Lead", self.party)
            target_lead.turnover = self.turnover
            target_lead.industry = self.industry
            target_lead.business_specifics = self.business_specifics
            target_lead.contact_by = self.contact_by
            target_lead.contact_date = self.contact_date
            if not target_lead.email_id:
                target_lead.email_id = self.email_id
            if not target_lead.lead_name:
                target_lead.lead_name = self.contact_person
            if not target_lead.mobile_no:
                target_lead.mobile_no = self.mobile_no
            target_lead.save(ignore_permissions=True)

    @frappe.whitelist()
    def send_mail(self, email_account=None, email_template=None):
        # if not self.meeting_party_representative:
        #     frappe.msgprint(_("Please enter Contact in Meeting Party Representative"))
        #     return

        if not email_account:
            frappe.throw(_("Please select an Email Account"))

        CRLF = "\r\n"

        email_account_doc = frappe.get_doc("Email Account", email_account)
        email_template_doc = frappe.get_doc("Email Template", email_template)

        # print("email_template_doc.response_html \n\n\n\n\n\n\n",email_template_doc.response)

        default_sender = email_account_doc.email_id
        default_sender_name = email_account_doc.name

        organizer = "ORGANIZER;CN=" + default_sender + ":mailto:" + default_sender
        dtstamp = datetime.now().strftime("%Y%m%dT%H%M%S")
        dtstart = get_datetime(self.meeting_from).strftime("%Y%m%dT%H%M%S")
        dtend = get_datetime(self.meeting_to).strftime("%Y%m%dT%H%M%S")
        attendees = []
        cc = []

        for cc_entry in self.email_cc_list:
            if cc_entry.cc:
                cc.append(cc_entry.cc)

        # for row in self.meeting_party_representative:
        #     attendees.append(row.email_id)
        attendees.append(self.email_id)

        subject = "Completed Meeting on %s " % get_datetime(self.meeting_from).strftime(
            "%A %d-%b-%Y"
        )
        attendee = ""
        for att in attendees:
            attendee += (
                "ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE"
                + CRLF
                + " ;CN="
                + att
                + ";X-NUM-GUESTS=0:mailto:"
                + att
                + CRLF
            )
        ical = (
            "BEGIN:VCALENDAR"
            + CRLF
            + """PRODID:-//Google Inc//Google Calendar 70.9054//EN"""
            + CRLF
            + "VERSION:2.0"
            + CRLF
            + "CALSCALE:GREGORIAN"
            + CRLF
        )
        ical += (
            "METHOD:REQUEST"
            + CRLF
            + "BEGIN:VEVENT"
            + CRLF
            + "DTSTART:"
            + dtstart
            + CRLF
            + "DTEND:"
            + dtend
            + CRLF
            + "DTSTAMP:"
            + dtstamp
            + CRLF
            + organizer
            + CRLF
        )
        ical += "UID:FIXMEUID" + dtstamp + CRLF
        ical += attendee + "CREATED:" + dtstamp + CRLF
        ical += (
            "LAST-MODIFIED:"
            + dtstamp
            + CRLF
            + "LOCATION:"
            + CRLF
            + "SEQUENCE:0"
            + CRLF
            + "STATUS:CONFIRMED"
            + CRLF
        )
        ical += "SUMMARY:" + subject + CRLF
        ical += "TRANSP:OPAQUE" + CRLF + "END:VEVENT" + CRLF + "END:VCALENDAR" + CRLF

        msg = MIMEMultipart("alternative")
        msg["Reply-To"] = default_sender
        msg["Date"] = formatdate(localtime=True)
        msg["Subject"] = subject
        msg["From"] = default_sender
        msg["To"] = ",".join(attendees)
        msg["Cc"] = ",".join(cc)

        msg.add_header("Content-class", "urn:content-classes:calendarmessage")

        base_url = get_url()

        updated_html_content = re.sub(
            r'src=[\'"](/files/[^\'"]+)',
            lambda m: f'src="{base_url}{m.group(1)}"',
            self.email_content
        )

        email_body = MIMEText(updated_html_content, "HTML")
        msg.attach(email_body)
        msgAlternative = MIMEMultipart("alternative")

        ical_atch = MIMEBase(
            "text", "calendar", **{"method": "REQUEST", "name": "invite.ics"}
        )
        ical_atch.set_payload(ical)
        encoders.encode_base64(ical_atch)
        ical_atch.add_header("Content-class", "urn:content-classes:calendarmessage")
        ical_atch.add_header(
            "Content-Disposition", 'attachment; filename="%s"' % ("invite.ics")
        )

        msgAlternative.attach(ical_atch)
        msg.attach(msgAlternative)

        password = get_decrypted_password(
            email_account_doc.doctype, email_account_doc.name, "password"
        )

        smtpserver = SMTPServer(
            server=email_account_doc.smtp_server,
            login=email_account_doc.email_id,
            password=password,
            port=email_account_doc.smtp_port,
            use_ssl=email_account_doc.use_ssl_for_outgoing,
            use_tls=email_account_doc.use_tls,
        )
        smtpserver.session.sendmail(
            default_sender, [self.email_id] + cc, msg.as_string()
        )

        doc = frappe.new_doc("Communication")
        doc.subject = subject
        doc.communication_medium = "Email"
        doc.sender = default_sender
        doc.recipients = self.email_id
        doc.cc = ",".join(cc)
        doc.content = self.discussion
        doc.communication_type = "Communication"
        doc.status = "Linked"
        doc.sent_or_received = "Sent"
        doc.sender_full_name = get_user_fullname(frappe.session.user)
        doc.reference_doctype = self.doctype
        doc.reference_name = self.name
        doc.reference_owner = frappe.session.user
        doc.user = frappe.session.user
        doc.email_account = default_sender_name
        doc.save(ignore_permissions=True)
        frappe.db.commit()


@frappe.whitelist()
def get_events(start, end, filters=None):
    """Returns events for Gantt / Calendar view rendering.
    :param start: Start date-time.
    :param end: End date-time.
    :param filters: Filters (JSON).
    """
    # filters = json.loads(filters)
    from frappe.desk.calendar import get_event_conditions

    conditions = get_event_conditions("Meeting", filters)

    data = frappe.db.sql(
        """
			select 
				name, meeting_from, meeting_to, organisation, party
			from 
				`tabMeeting`
			where
				(meeting_from <= %(end)s and meeting_to >= %(start)s) {conditions}
			""".format(
            conditions=conditions
        ),
        {"start": start, "end": end},
        as_dict=True,
        update={"allDay": 0},
    )

    if not data:
        return []

    data = [x.name for x in data]

    return frappe.db.get_list(
        "Meeting",
        {"name": ("in", data), "docstatus": 1},
        ["name", "meeting_from", "meeting_to", "organisation", "party"],
    )


@frappe.whitelist()
def update_discussion(docname):
    doc = frappe.get_doc("Meeting", docname)

    message = (
        "<p>The meeting will cover the following agenda points and discussions:</p>"
    )
    message += "<table border='1' style='width:100%; border-collapse:collapse;'>"
    message += "<thead><tr>"
    message += "<td style='text-align:left; padding:8px;'>Meeting Agenda</td>"
    message += "<td style='text-align:left; padding:8px;'>Discussion</td>"
    message += "<td style='text-align:left; padding:8px;'>Conclusion</td>"
    message += "<td style='text-align:left; padding:8px;'>Date</td>"
    message += "</tr></thead><tbody>"

    if doc.actionables:
        for row in doc.actionables:
            message += "<tr>"
            message += f"<td style='padding:8px;'>{row.meeting_agenda or ''}</td>"
            message += f"<td style='padding:8px;'>{row.actionable or ''}</td>"
            message += f"<td style='padding:8px;'>{row.conclusion or ''}</td>"
            message += f"<td style='padding:8px;'>{row.date or ''}</td>"
            message += "</tr>"

    message += "</tbody></table>"

    doc.discussion = message
    doc.save()
    frappe.db.commit()

    return "Discussion updated successfully."


@frappe.whitelist()
def create_task(
    actionable,
    responsible,
    exp_start_date,
    exp_end_date,
    actionable_row_id=None,
    meeting_name=None,
):
    if (
        not actionable
        or not responsible
        or not exp_end_date
        or not actionable_row_id
        or not meeting_name
    ):
        frappe.throw("All fields are required to create a task.")

    # Create a new Task document
    task = frappe.get_doc(
        {
            "doctype": "Task",
            "subject": actionable,  # Meeting agenda becomes the subject
            "status": "Open",
            "exp_start_date": exp_start_date,  # Expected start date
            "exp_end_date": exp_end_date,  # Expected completion date
            "custom_employee": responsible,  # Employee ID as the task's responsible person
            "type": "Special",
            "is_group": 1,
            "priority": "High",
        }
    )
    task.insert(ignore_permissions=True)  # Insert the task into the database
    frappe.db.commit()  # Commit the transaction

    # Update the `task_id` in the corresponding row of the child table
    frappe.db.sql(
        """
        UPDATE `tabMeeting Actionable`
        SET task_id = %s
        WHERE parent = %s AND name = %s
        """,
        (task.name, meeting_name, actionable_row_id),
    )
    frappe.db.commit()

    return "created"


@frappe.whitelist()
def get_address_message(meeting_address):
    # Fetch the address details using the get_address_display function
    address_message = get_address_display(meeting_address)

    if not address_message:
        # If no address found, return a default message
        address_message = "No address details available."

    return address_message


# @frappe.whitelist()
# def send_mail(docname, email_template):
#     doc = frappe.get_doc("Meeting", docname)
#     template = frappe.get_doc("Email Template", email_template)

#     email_content = template.response_html or ""

#     def format_date(value, format="%Y-%m-%d %H:%M:%S"):
#         if isinstance(value, str):
#             value = getdate(value)
#         return value.strftime(format) if value else ""

#     meeting_arranged_by = frappe.db.get_value("User", {"email": doc.meeting_arranged_by}, "full_name")

#     replacements = {
#         "{{ meeting_fromtotime }}": format_meeting_fromtotime(doc.meeting_from, doc.meeting_to),
#         "{{ next_meeting_fromtotime }}": format_next_meeting_fromtotime(
#             doc.contact_date, doc.next_meeting_from, doc.next_meeting_to
#         ),
#         # "{{ meeting_to }}": format_date(doc.meeting_to),
#         "{{ contact_person }}": doc.contact_person or "",
#         "{{ address_display }}": get_address_message(doc.meeting_address)
#         if doc.meeting_address else "No address details available.",
#         "{{ meeting_arranged_by }}": meeting_arranged_by or "",
#         "{{ meeting_type }}": doc.meeting_type or "",
#         "{{ discussion }}": doc.discussion or "",
#         "{{ meeting_agenda }}": doc.meeting_agenda or "",
#         "{{ organisation }}": doc.organisation or doc.contact or "",
#         "{{ contact_date }}": format_date(doc.contact_date, "%Y-%m-%d"),
#         "{{ next_meeting_from }}": format_date(doc.next_meeting_from),
#         "{{ next_meeting_to }}": format_date(doc.next_meeting_to),
#         "{{ representative.participate_name }}": get_representative_names(
#             doc.meeting_company_representative, "participate_name"
#         ),
#         "{{ representative.full_name }}": get_representative_names(
#             doc.meeting_party_representative, "full_name"
#         ),
#         "{{ mom_table_html }}": doc.build_mom_table_html() if hasattr(doc, 'build_mom_table_html') else ""
#     }

#     for placeholder, value in replacements.items():
#         email_content = email_content.replace(placeholder, value)

#     email_content = re.sub(r"{{[^{}]*}}", "", email_content)
#     email_content = re.sub(r"{%[^{}]*%}", "", email_content)

#     return email_content


# def get_representative_names(representatives, field):
#     """Helper function to get names/contacts of representatives, comma separated and new line"""
#     if representatives:
#         # Join the representative names/contacts with commas, then replace commas with new lines
#         return ",\n".join(
#             [getattr(rep, field) for rep in representatives if getattr(rep, field)]
#         )
#     return ""


@frappe.whitelist()
def user_with_content_writer_role():
    """
    Fetch users who have the 'Content Writer' role assigned and return them.
    """
    users = frappe.get_all(
        "User", filters={"enabled": 1}, fields=["name", "full_name", "email"]
    )

    content_writer_users = [
        {"user_id": user["name"], "full_name": user["full_name"]}
        for user in users
        if "Content Writer" in frappe.get_roles(user["name"])
    ]

    return content_writer_users




# from frappe.utils import get_datetime, format_datetime

# def format_meeting_fromtotime(meeting_from, meeting_to):
#     if not meeting_from or not meeting_to:
#         return ""

#     meeting_from = get_datetime(meeting_from)
#     meeting_to = get_datetime(meeting_to)

#     # Example format: 21 May 2025, 10:00 AM - 11:30 AM
#     date_str = meeting_from.strftime("%d %b %Y")
#     time_from = meeting_from.strftime("%I:%M %p")
#     time_to = meeting_to.strftime("%I:%M %p")

#     return f"{date_str}, {time_from} - {time_to}"


# def format_next_meeting_fromtotime(contact_date, next_meeting_from, next_meeting_to):
#     # print("date \n\n\n\n\n\n\n",contact_date , next_meeting_from , next_meeting_to)
#     if not contact_date or not next_meeting_from or not next_meeting_to:
#         return ""

#     contact_date = get_datetime(contact_date).strftime("%d %b %Y")
#     time_from = get_datetime(next_meeting_from).strftime("%I:%M %p")
#     time_to = get_datetime(next_meeting_to).strftime("%I:%M %p")

#     # print("date updated \n\n\n\n\n\n\n", contact_date , time_from , time_to)

#     return f"{contact_date}, {time_from} - {time_to}"

import re
import frappe
from frappe.utils import getdate, get_time
from datetime import datetime, date, time


def format_time_safe(t):
    if not t:
        return ""
    try:
        if isinstance(t, str):
            t = get_time(t)
        if isinstance(t, time):
            return t.strftime("%I:%M %p")  # or "%H:%M:%S" for 24hr format
    except Exception:
        return str(t)
    return str(t)

def format_date_safe(d):
    if not d:
        return ""
    try:
        if isinstance(d, str):
            d = getdate(d)
        if isinstance(d, date):
            return d.strftime("%Y-%m-%d")
    except Exception:
        return str(d)
    return str(d)

def format_datetime_safe(dt):
    if not dt:
        return ""
    try:
        if isinstance(dt, str):
            dt = frappe.utils.get_datetime(dt)
        if isinstance(dt, datetime):
            return dt.strftime("%d-%m-%Y %I:%M %p")
    except Exception:
        return str(dt)
    return str(dt)

def format_next_meeting_fromtotime(contact_date, next_from, next_to):
    if not contact_date or not next_from or not next_to:
        return ""
    try:
        if isinstance(contact_date, str):
            contact_date = getdate(contact_date)
        if isinstance(next_from, str):
            next_from = get_time(next_from)
        if isinstance(next_to, str):
            next_to = get_time(next_to)
        date_part = contact_date.strftime("%d-%m-%Y")
        from_time = next_from.strftime("%I:%M %p")
        to_time = next_to.strftime("%I:%M %p")
        return f"{date_part}, {from_time} - {to_time}"
    except Exception:
        return f"{contact_date}, {next_from} - {next_to}"

def format_meeting_fromtotime(meeting_from, meeting_to):
    if not meeting_from or not meeting_to:
        return ""
    try:
        if isinstance(meeting_from, str):
            meeting_from = frappe.utils.get_datetime(meeting_from)
        if isinstance(meeting_to, str):
            meeting_to = frappe.utils.get_datetime(meeting_to)
        date_part = meeting_from.strftime("%d-%m-%Y")
        from_time = meeting_from.strftime("%I:%M %p")
        to_time = meeting_to.strftime("%I:%M %p")
        return f"{date_part}, {from_time} - {to_time}"
    except Exception:
        return f"{meeting_from} - {meeting_to}"

# def get_address_message(address_name):
#     return frappe.get_value("Address", address_name, "address_line1") or "Address not found"

def get_representative_names(table, fieldname):
    return ", ".join([getattr(row, fieldname, "") for row in table]) if table else ""


