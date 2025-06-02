# Copyright (c) 2023, Finbyz Tech PVT LTD and contributors
# For license information, please see license.txt


from __future__ import unicode_literals
import frappe
import json, os, datetime
from frappe.model.document import Document
from frappe.model.mapper import get_mapped_doc
from frappe import msgprint, db, _
from frappe.core.doctype.communication.email import make
from frappe.utils import get_datetime ,format_datetime , getdate
from frappe.contacts.doctype.address.address import (
    get_address_display,
    get_default_address,
)
from frappe.contacts.doctype.contact.contact import (
    get_contact_details,
    get_default_contact,
)
from email.mime.multipart import MIMEMultipart
from email.mime.base import MIMEBase
from email.mime.text import MIMEText
from email.utils import COMMASPACE, formatdate
from email import encoders
from frappe.email.smtp import SMTPServer
import smtplib
from frappe.utils.user import get_user_fullname
import re

from frappe.utils.password import get_decrypted_password
from frappe.email.doctype.email_account.email_account import EmailAccount
from datetime import datetime
from frappe.desk.form.load import get_attachments
from drive.api.files import create_folder

class MeetingSchedule(Document):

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
        self.update_date_on_agenda()
        self.set_send_invitation_message()
        self.remove_spaces_from_Reference()
        self.create_drive_folder()
        self.prevent_rescheduling_after_confirmation()
        self.update_pre_meeting_agenda()
        self.set_employee_from_meeting_arranger()

    def set_employee_from_meeting_arranger(self):
        if self.meeting_arranged_by:
            meeting_arranged_by = frappe.get_value(
                "Employee", {"user_id": self.meeting_arranged_by }, ["name"]
            )
            self.employee = meeting_arranged_by

    def update_pre_meeting_agenda(self):
        if not self.pre_meeting:
            return

        try:
            pre_meeting_doc = frappe.get_doc("Pre Meeting", self.pre_meeting)

            existing_agendas = set([a.meeting_agenda for a in pre_meeting_doc.meeting_agendas])
            new_agenda_added = False

            for agenda in self.meeting_agendas:
                if agenda.meeting_agenda not in existing_agendas:
                    pre_meeting_doc.append("meeting_agendas", {
                        "meeting_agenda": agenda.meeting_agenda
                    })
                    new_agenda_added = True

            if new_agenda_added:
                pre_meeting_doc.save(ignore_permissions=True)
                frappe.db.commit()

        except frappe.DoesNotExistError:
            frappe.log_error(f"Pre-meeting with ID {self.pre_meeting} not found", "update_pre_meeting_agenda")



    def create_drive_folder(self):
        # Safely fetch Drive Team name
        meeting_team_name = frappe.db.get_value("Drive Team", {"title": "Meeting Management"}, "name")
        if not meeting_team_name:
            frappe.logger().warning("Drive Team 'Meeting Management' not found. Skipping folder creation.")
            return

        # Safely fetch parent folder (Drive File)
        pre_meeting_folder_name = frappe.db.get_value(
            "Drive File",
            {
                "title": "Meeting Schedule",
                "team": meeting_team_name,
                "is_group": 1,
                "is_active": 1
            },
            "name"
        )
        if not pre_meeting_folder_name:
            frappe.logger().warning("Drive File 'Meeting Schedule' not found. Skipping folder creation.")
            return

        # Check if folder already exists
        existing_folder = frappe.db.exists(
            "Drive File",
            {
                "team": meeting_team_name,
                "title": self.name,
                "is_group": 1,
                "parent_entity": pre_meeting_folder_name,
                "is_active": 1,
            }
        )

        if existing_folder:
            frappe.logger().info(f"Drive folder already exists for MeetingSchedule: {self.name}")
            return

        try:
            # Create folder using drive API
            create_folder(team=meeting_team_name, title=self.name, personal=False, parent=pre_meeting_folder_name)
            frappe.logger().info(f"Drive folder created for MeetingSchedule: {self.name}")
        except Exception:
            frappe.log_error(frappe.get_traceback(), f"Failed to create Drive folder for MeetingSchedule: {self.name}")


    def remove_spaces_from_Reference(self):
        if self.reference_name:
            self.reference_name = self.reference_name.strip()
        

    def on_update(self):
        """Ensure attachments are copied only after the document is fully inserted."""
        if self.meeting_id:
            self.copy_attachments()

    def copy_attachments(self):
        """Fetch and attach files from Meeting Schedule to Meeting"""
        if not self.meeting_id:
            frappe.throw("Meeting is not linked, cannot copy attachments.")

        attachments = get_attachments("Meeting", self.meeting_id)

        for attachment in attachments:
            new_file = frappe.get_doc(
                {
                    "doctype": "File",
                    "file_url": attachment.file_url,
                    "file_name": attachment.file_name,
                    "attached_to_doctype": "Meeting Schedule",
                    "attached_to_name": self.name,  
                }
            )
            new_file.insert(ignore_permissions=True)

        


    def set_send_invitation_message(self):
        try:
            # Format datetime ranges
            start_date = format_datetime(self.scheduled_from, "MMMM d, yyyy")
            from_time = format_datetime(self.scheduled_from, "hh:mm a")
            to_time = format_datetime(self.scheduled_to, "hh:mm a")

            organized_by = ""
            designation = ""
            if self.meeting_arranged_by:
                organized_by = frappe.db.get_value("User", self.meeting_arranged_by, "full_name") or ""
                designation = frappe.db.get_value("Employee",{"user_id":self.meeting_arranged_by},"designation")
                contact= frappe.db.get_value("Employee",{"user_id":self.meeting_arranged_by},"cell_number")

            

            # Start message composition
            message = f"""
                <p>Dear <strong> {self.contact_person_name} </strong>,</p>
                <p>Greetings from <strong>{self.company}</strong></p>

                <p>As discussed, you are cordially invited to attend a meeting.</p>
                <p>The meeting details are as follows:</p><br>

                <h4>Meeting Details:</h4>
                <ul>
                    <li><strong>Topic:</strong> {self.meeting_schedule_agenda or 'Meeting'}</li>
                    <li><strong>Date:</strong> {start_date}</li>
                    <li><strong>Time:</strong> {from_time} to {to_time}</li>
            """

            # Include venue if available
            if self.meeting_type == "Physical":
                if self.meeting_address:
                    try:
                        address = frappe.get_doc("Address", self.meeting_address)
                        full_address = ", ".join(filter(None, [
                            address.address_line1,
                            address.address_line2,
                            address.city,
                            address.pincode
                        ]))
                        message += f"<li><strong>Venue:</strong> {full_address} .</li>"
                    except frappe.DoesNotExistError:
                        message += f"<li><strong>Venue:</strong></li>"
            elif self.meeting_type == "Virtual":
                if self.virtual_id:
                    message += f"<li><strong>Venue:</strong> {self.virtual_id} .</li>" 
            # else:
            #     message += f"<li><strong>Venue:</strong> </li>"
                

            if organized_by:
                message += f"<li><strong>Organized By:</strong> {organized_by}</li>"

            message += "</ul>"

            # Add agenda points
            if self.meeting_agendas:
                message += "<p><strong>Agenda:</strong></p><ul>"
                for agenda in self.meeting_agendas:
                    message += f"<li>{agenda.meeting_agenda}</li>"
                message += "</ul><br>"

            # Closing statement
            message += """
                <p>We value your participation and look forward to your valuable inputs. 
                Kindly confirm your availability by replying to this email.</p>

                <p>If you have any questions or need further details, please feel free to reach out.</p><br>

                <strong><p>Warmest Regards,</strong><br>
               
            """

            if organized_by:
                message += f"<strong>{organized_by}</strong><br>"
            
            if designation:
                message += f"<strong>{designation}</strong><br>"
            if self.company:
                message += f"<strong>{self.company}</strong><br>"
            if contact:
                message += f"<strong>Contact:{contact}</strong>"
           

            self.invitation_message = message
            frappe.db.commit()

        except Exception as e:
            frappe.log_error(frappe.get_traceback(), "Error in set_send_invitation_message")
            self.invitation_message = "Unable to generate meeting invitation message."

        


    def update_date_on_agenda(self):
        """Ensure agenda.date is always set from scheduled_from, and update if rescheduled."""

        if not self.scheduled_from:
            return
        
        new_meeting_date = get_datetime(self.scheduled_from).date()
        old_doc = self.get_doc_before_save()
        old_meeting_date = get_datetime(old_doc.scheduled_from).date() if old_doc and old_doc.scheduled_from else None

        # Collect agendas that already have dates
        existing_agendas = {
            agenda.meeting_agenda for agenda in self.meeting_agendas if agenda.date
        }

        for agenda in self.meeting_agendas:
            # Case 1: If agenda.date is missing and the agenda wasn't already dated
            if not agenda.date and agenda.meeting_agenda not in existing_agendas:
                agenda.date = new_meeting_date

            # Case 2: If workflow_state is "Scheduled" and agenda.date matches old date, update it
            elif self.workflow_state == "Scheduled" and old_meeting_date and getdate(agenda.date) == old_meeting_date:
                agenda.date = new_meeting_date

    
    # def update_date_on_agenda(self):
    #     """Automatically update Meeting Agendas with the extracted date from scheduled_from."""
    #     if self.scheduled_from:
    #         meeting_date = get_datetime(self.scheduled_from).date()

    #         existing_agendas = {
    #             agenda.meeting_agenda for agenda in self.meeting_agendas if agenda.date
    #         }

    #         for agenda in self.meeting_agendas:
    #             if not agenda.date and agenda.meeting_agenda not in existing_agendas:
    #                 agenda.date = meeting_date




    # def update_date_on_agenda(self):
    #     """Update agenda dates if scheduled_from has changed and workflow_state is Scheduled."""
    #     if self.workflow_state != "Scheduled" or not self.scheduled_from:
    #         return

    #     new_meeting_date_str = get_datetime(self.scheduled_from).date()


    #     old_date_str = None
    #     old_doc = self.get_doc_before_save()
    #     if old_doc and old_doc.scheduled_from:
    #         old_date_str = datetime.strptime(str(old_doc.scheduled_from), "%Y-%m-%d %H:%M:%S").date().strftime("%Y-%m-%d")

    #     for agenda in self.meeting_agendas:
    #         agenda_date_str = (
    #             agenda.date.strftime("%Y-%m-%d") if isinstance(agenda.date, datetime)
    #             else str(agenda.date)
    #         )

    #         if old_date_str and agenda_date_str == old_date_str:
    #             agenda.date = new_meeting_date_str


            
    def prevent_rescheduling_after_confirmation(self):
        """Prevent changes to scheduled_from or scheduled_to if workflow_state is not 'Scheduled'."""
        old_doc = self.get_doc_before_save()

        if not old_doc:
            return  # New document; nothing to compare

        if self.workflow_state != "Scheduled":
            old_from = str(old_doc.scheduled_from)
            old_to = str(old_doc.scheduled_to)
            new_from = str(self.scheduled_from)
            new_to = str(self.scheduled_to)

            if old_from != new_from or old_to != new_to:
                frappe.throw(_("You cannot change the meeting schedule From and To Date & Time after it has been Started"))




    @frappe.whitelist()
    def send_invitation(self, email_account=None):
        if not self.email_id:
            frappe.throw(_("Please enter email id"))
            return

        # Check if an email account is selected
        if not email_account:
            frappe.throw(_("Please select an Email Account"))

        # Define CRLF for newlines
        CRLF = "\r\n"

        # Get the email account details based on the selected account
        email_account_doc = frappe.get_doc("Email Account", email_account)

        default_sender = email_account_doc.email_id
        default_sender_name = email_account_doc.name

        organizer = "ORGANIZER;CN=" + default_sender + ":mailto:" + default_sender
        dtstamp = datetime.now().strftime("%Y%m%dT%H%M%S")
        dtstart = get_datetime(self.scheduled_from).strftime("%Y%m%dT%H%M%S")
        dtend = get_datetime(self.scheduled_to).strftime("%Y%m%dT%H%M%S")

        attendees = [self.email_id]
        cc = []

        # Loop through the child table to get CC email addresses
        for cc_entry in self.email_cc_list:
            if cc_entry.cc:
                cc.append(cc_entry.cc)

        subject = "Scheduled Meeting on %s " % get_datetime(
            self.scheduled_from
        ).strftime("%A %d-%b-%Y")
        cleanr = re.compile("<.*?>")
        attendee = ""

        # Create iCalendar attendee information for each CC recipient
        for att in cc:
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
        msg["To"] = self.email_id  # Set only the main recipient here
        msg["Cc"] = ",".join(cc)  # Set only the CC recipients here
        msg.add_header("Content-class", "urn:content-classes:calendarmessage")

        email_body = ""
        if self.invitation_message:
            email_body = MIMEText(self.invitation_message, "html")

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

        # Use the selected email account to send the email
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

        # Send email only to the main recipient and CC recipients
        smtpserver.session.sendmail(
            default_sender, [self.email_id] + cc, msg.as_string()
        )  # Send to both To and CC recipients

        doc = frappe.new_doc("Communication")
        doc.subject = subject
        doc.communication_medium = "Email"
        doc.sender = default_sender
        doc.recipients = self.email_id
        doc.cc = ",".join(cc)  # Store CC recipients in Communication record
        doc.content = self.invitation_message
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

        # frappe.msgprint("Mail Sent Successfully")


@frappe.whitelist()
def make_meeting(source_name, target_doc=None):
    def postprocess(source_doc, target_doc):
        # If you need to set anything not handled by field_map
        target_doc.schedule_ref = source_doc.name

    doclist = get_mapped_doc(
        "Meeting Schedule",
        source_name,
        {
            "Meeting Schedule": {
                "doctype": "Meeting",
                "field_map": {
                    "name": "meeting_schedule",
                    "scheduled_from": "meeting_from",
                    "scheduled_to": "meeting_to",
                    "meeting_schedule_agenda": "meeting_agenda",
                    "contact": "contact_person",
                    "contact_person_name": "contact",
                    "email_id": "email_id",
                    "meeting_location": "meeting_location",
                    "organisation": "organisation",
                    "meeting_type": "meeting_type",
                    "meeting_source": "meeting_source",
                    # "country": "country",
                    # "state": "state",
                    # "district": "district",
                    "meeting_address": "meeting_address"
                },
                "field_no_map": [
                    "naming_series",
                    "lead",
                    "customer",
                    "opportunity",
                ],
            },
            "Meeting Agenda": {
                "doctype": "Meeting Actionable",
                "field_map": {
                    "meeting_agenda": "meeting_agenda",
                    "date": "date"
                },
            },
        },
        target_doc,
        postprocess=postprocess
    )
    return doclist


@frappe.whitelist()
def add_meeting_agendas(meeting_id, source_name):
    """Add only new meeting agendas from Meeting Schedule, avoiding duplicates."""
    meeting = frappe.get_doc("Meeting", meeting_id)
    meeting.flags.ignore_reschedule_check = True  # ✅ Add this line

    meeting_schedule = frappe.get_doc("Meeting Schedule", source_name)

    existing_agendas = {agenda.meeting_agenda for agenda in meeting.actionables}

    for agenda in meeting_schedule.meeting_agendas:
        if agenda.meeting_agenda not in existing_agendas:
            meeting.append(
                "actionables",
                {"meeting_agenda": agenda.meeting_agenda, "date": agenda.date},
            )
    meeting.meeting_from = meeting_schedule.scheduled_from
    meeting.meeting_to = meeting_schedule.scheduled_to
    meeting.workflow_state = "Start Meeting"
    meeting.meeting_schedule = source_name
    meeting.meeting_agenda = meeting_schedule.meeting_schedule_agenda
    meeting.meeting_arranged_by = meeting_schedule.meeting_arranged_by
    meeting.party_type = meeting_schedule.party_type
    meeting.party = meeting_schedule.party
    meeting.contact_person = meeting_schedule.contact
    meeting.contact = meeting_schedule.contact_person_name
    meeting.email_id = meeting_schedule.email_id
    meeting.meeting_location = meeting_schedule.meeting_location
    meeting.organisation = meeting_schedule.organisation
    meeting.meeting_type = meeting_schedule.meeting_type
    meeting.virtual_id = meeting_schedule.virtual_id
    meeting.meeting_address = meeting_schedule.meeting_address
    meeting.contact_by = None
    meeting.contact_date = None
    meeting.next_meeting_from = None
    meeting.next_meeting_to = None


    meeting.save()
    meeting.reload()


@frappe.whitelist()
def create_new_meeting(source_name):
    source = frappe.get_doc("Meeting Schedule", source_name)

    # Create new Meeting doc
    meeting = frappe.new_doc("Meeting")
    meeting.meeting_agenda = source.meeting_schedule_agenda
    meeting.meeting_arranged_by = source.meeting_arranged_by
    meeting.party_type = source.party_type
    meeting.party = source.party
    meeting.contact_person = source.contact
    meeting.contact = source.contact_person_name
    meeting.email_id = source.email_id
    meeting.meeting_from = source.scheduled_from
    meeting.meeting_to = source.scheduled_to
    meeting.meeting_location = source.meeting_location
    meeting.organisation = source.organisation
    meeting.meeting_type = source.meeting_type
    meeting.virtual_id = source.virtual_id
    meeting.meeting_source = source.meeting_source
    meeting.meeting_address = source.meeting_address
    meeting.meeting_schedule = source_name  # optional reverse link

    # Copy child table rows (Meeting Agenda → Meeting Actionable)
    for row in source.meeting_agendas:
        meeting.append("actionables", {
            "meeting_agenda": row.meeting_agenda,
            "date": row.date
        })

    # Save the new record
    meeting.insert(ignore_permissions=True)
    frappe.db.commit()


    return {"name": meeting.name}



@frappe.whitelist()
def make_pre_meeting(source_name, target_doc=None):
    doclist = get_mapped_doc(
        "Meeting Schedule",
        source_name,
        {
            "Meeting Schedule": {
                "doctype": "Pre Meeting",
                "field_map": {
                    "name": "schedule_ref",
                    "name":"meeting_schedule",
                    "scheduled_from": "meeting_from",
                    "meeting_schedule_agenda": "pre_meeting_agenda",
                    "scheduled_to": "meeting_to",
                    "contact_person_name": "contact_person_name",
                    "contact": "contact",
                    "email_id": "email_id",
                    "meeting_location": "meeting_location",
                    "organisation": "organisation",
                    # "country": "country",
                    # "state": "state",
                    # "district": "district",
                    "meeting_address": "meeting_address",
                    # "meeting_details": "meeting_details",
                },
                "field_no_map": [
                    "naming_series",
                    "lead",
                    "customer",
                    "opportunity",
                ],
            },
            "Meeting Agenda": {
                "doctype": "Pre Meeting Agenda",
                "field_map": {"meeting_agenda": "meeting_agenda", "date": "date"},
            },
        },
        target_doc,
    )
    return doclist


@frappe.whitelist()
def make_reschedule_meeting(source_name, target_doc=None):
    def postprocess(source, target):
        target.scheduled_from = source.contact_date
        target.scheduled_to = source.contact_date

    doclist = get_mapped_doc(
        "Meeting",
        source_name,
        {
            "Meeting": {
                "doctype": "Meeting Schedule",
                "field_map": {
                    "name": "schedule_ref",
                    "meeting_agenda": "meeting_schedule_agenda",
                    "contact": "contact_person_name",
                    "contact_person": "contact",
                    "email_id": "email_id",
                    "meeting_location": "meeting_location",
                    "organisation": "organisation",
                    # "country": "country",
                    # "state": "state",
                    # "district": "district",
                    "meeting_address": "meeting_address",
                    # "meeting_details": "meeting_details",
                    "contact_by": "meeting_arranged_by",
                },
                "field_no_map": [
                    "naming_series",
                    "lead",
                    "customer",
                    "opportunity",
                ],
            },
            "Meeting Actionable": {
                "doctype": "Meeting Agenda",
                "field_map": {
                    "meeting_agenda": "meeting_agenda",
                    "date":"date"

                },
            },
        },
        target_doc,
        postprocess=postprocess,
    )

    return doclist



@frappe.whitelist()
def process_reschedule(meeting, next_contact_by, next_contact_date):
    # Update original Meeting doc
    doc = frappe.get_doc("Meeting", meeting)
    doc.contact_by = next_contact_by
    doc.contact_date = next_contact_date
    doc.save()

    # Create Meeting Schedule entry
    schedule = frappe.new_doc("Meeting Schedule")
    schedule.meeting_id = doc.name
    schedule.meeting_schedule_agenda = doc.meeting_agenda
    schedule.party_type = doc.party_type
    schedule.party = doc.party
    schedule.contact_person_name = doc.contact
    schedule.contact = doc.contact_person
    schedule.email_id = doc.email_id
    schedule.meeting_location = doc.meeting_location
    schedule.organisation = doc.organisation
    # schedule.country = doc.country
    # schedule.state = doc.state
    # schedule.district = doc.district
    schedule.meeting_address = doc.meeting_address
    # schedule.meeting_details = doc.meeting_details
    schedule.meeting_arranged_by = next_contact_by
    schedule.scheduled_from = next_contact_date
    schedule.scheduled_to = next_contact_date

    # Map agendas (if applicable)
    for agenda in doc.get("actionables"):
        schedule.append("meeting_agendas", {
            "meeting_agenda": agenda.meeting_agenda,
            "date": agenda.date
        })

    schedule.save()
    frappe.db.commit()
    return schedule.name


@frappe.whitelist()
def agenda_to_meeting(source_name, meeting_agenda, target_doc=None):
    def postprocess(source, target):
        target.meeting_agenda = meeting_agenda  
    
        target.actionables = []
        target.meeting_party_representative = []
        target.meeting_company_representative = []


    doclist = get_mapped_doc(
        "Meeting",
        source_name,
        {
            "Meeting": {
                "doctype": "Meeting",
                "field_map": {
                    "name": "schedule_ref",
                    "contact_person": "contact_person",
                    "contact": "contact",
                    "email_id": "email_id",
                    "meeting_location": "meeting_location",
                    "organisation": "organisation",
                    # "country": "country",
                    # "state": "state",
                    # "district": "district",
                    "meeting_address": "meeting_address",
                    # "meeting_details": "meeting_details",
                },
                "field_no_map": [
                    "naming_series",
                    "lead",
                    "customer",
                    "opportunity",
                    "discussion",
                ],
            }
        },
        target_doc,
        postprocess=postprocess,  
    )

    return doclist




@frappe.whitelist()
def get_events(start, end, filters=None):
    """Returns events for Gantt / Calendar view rendering.
    :param start: Start date-time.
    :param end: End date-time.
    :param filters: Filters (JSON).
    """
    filters = json.loads(filters)
    from frappe.desk.calendar import get_event_conditions

    conditions = get_event_conditions("Meeting Schedule", filters)

    data = frappe.db.sql(
        """
			select 
				name, scheduled_from, scheduled_to, organisation
			from 
				`tabMeeting Schedule`
			where
				(scheduled_from <= %(end)s and scheduled_to >= %(start)s) {conditions}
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
        "Meeting Schedule",
        {"name": ("in", data), "docstatus": 1},
        ["name", "scheduled_from", "scheduled_to", "organisation"],
    )


@frappe.whitelist()
def get_party_details(party=None, party_type=None, ignore_permissions=False):

    if not party:
        return {}

    if not frappe.db.exists(party_type, party):
        frappe.throw(_("{0}: {1} does not exists").format(party_type, party))

    return _get_party_details(party, party_type, ignore_permissions)


def _get_party_details(party=None, party_type=None, ignore_permissions=False):

    out = frappe._dict({party_type.lower(): party})

    if not ignore_permissions and not frappe.has_permission(party_type, "read", party):
        frappe.throw(_("Not permitted for {0}").format(party), frappe.PermissionError)

    # set_organisation_details(out, party, party_type)

    party = frappe.get_doc(party_type, party)

    set_address_details(out, party, party_type)
    set_contact_details(out, party, party_type)
    set_other_values(out, party, party_type)

    return out


def set_organisation_details(out, party, party_type):

    organisation = None

    if party_type == "Lead":
        organisation = frappe.db.get_value("Lead", {"name": party}, "company_name")
    elif party_type == "Customer":
        organisation = frappe.db.get_value("Customer", {"name": party}, "customer_name")
    elif party_type == "Opportunity":
        organisation = frappe.db.get_value(
            "Opportunity", {"name": party}, "customer_name"
        )
    elif party_type == "Supplier":
        organisation = frappe.db.get_value("Supplier", {"name": party}, "supplier_name")
    elif party_type == "Sales Partner":
        organisation = frappe.db.get_value("Sales Partner", {"name": party})
    elif party_type == "Contact":
        organisation = frappe.db.get_value("Contact", {"name": party})

    out.update({"organisation": organisation})


def set_address_details(out, party, party_type):
    # Determine billing_address_field based on party_type
    billing_address_field = (
        "customer_address"
        if party_type
        in ["Lead", "Supplier", "Sales Partner", "Customer", "Meeting Participant"]
        else f"{party_type.lower()}_address"
    )

    print("billing_address_field:", billing_address_field)

    # Handling for party_type = 'Contact'
    if party_type == "Contact":
        # Fetch links from Contact's child table
        links = frappe.get_all(
            "Dynamic Link",
            filters={"parenttype": "Contact", "parent": party.name},
            fields=["link_doctype", "link_name"],
        )

        # Loop through each link to get the default address
        for link in links:
            link_doctype = link.get("link_doctype")
            link_name = link.get("link_name")

            # Get default address based on the linked doctype and name
            default_address = get_default_address(link_doctype, link_name)

            if default_address:
                out[billing_address_field] = default_address
                out.address_display = get_address_display(default_address)
                break  # Stop after finding the first valid address

    else:
        # For other party types (Lead, Customer, etc.)
        out[billing_address_field] = get_default_address(party_type, party.name)
        out.address_display = get_address_display(out[billing_address_field])


def set_contact_details(out, party, party_type):

    # if party_type == "Lead":
    #     if not party.company_name:
    #         out.update(
    #             {
    #                 "contact_person": None,
    #                 "contact_display": party.lead_name,
    #                 "contact_email": party.email_id,
    #                 "contact_mobile": party.mobile_no,
    #                 "contact_phone": party.phone,
    #                 "company_name": party.company_name,
                    
    #             }
    #         )
    #         return
    # elif party_type == "Opportunity":
    #     out.update(
    #         {
    #             "contact_display": party.party_name,
    #             "contact_person": party.contact_person,
    #             "contact_email": party.contact_email,
    #             "contact_mobile": party.contact_mobile,
    #         }
    #     )
    # elif party_type == "Contact":
    #     out.update(
    #         {
    #             "contact_display": party.full_name,
    #             # "contact_person": party.first_name,
    #             "contact_email": party.email_id,
    #             "contact_mobile": party.mobile_no,
    #         }
    #     )
    #     return

    out.contact_person = get_default_contact(party_type, party.name)

    if out.contact_person:
        out.update(get_contact_data(out.contact_person))


def get_contact_data(contact):   
    contact = frappe.get_doc("Contact", contact)

    return {
        "contact_person": contact.get("name"),
        "contact_display": contact.get("full_name"),
        "contact_email": contact.get("email_id"),
        "contact_mobile": contact.get("mobile_no"),
        "contact_phone": contact.get("phone"),
        "contact_designation": contact.get("designation"),
        "contact_department": contact.get("department"),
        "company_name": contact.get("company_name"),
    }

def set_other_values(out, party, party_type):
    # copy
    if party_type == "Customer":
        to_copy = ["customer_name", "customer_group", "territory", "language"]
    else:
        to_copy = ["supplier_name", "supplier_type", "language"]
    for f in to_copy:
        out[f] = party.get(f)


@frappe.whitelist()
def get_linked_doctypes(contact):
    link = frappe.db.get_value("Address", {"link_name": contact}, "link_doctype")
    return link
