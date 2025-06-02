# Copyright (c) 2025, Finbyz Tech PVT LTD and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document
from frappe.contacts.address_and_contact import (
    delete_contact_and_address,
    load_address_and_contact,
)


class MeetingParticipant(Document):
    def onload(self):
        load_address_and_contact(self)
        # customer = frappe.db.get_value("Customer", {"lead_name": self.name})
        # self.get("__onload").is_customer = customer
        # self.set_onload("linked_prospects", self.get_linked_prospects())

    def after_insert(self):
        create_new_contact(
            party_type="Meeting Participant",
            party=self.name,
            contact_person_name=self.participate_name,
            mobile_no=self.mobile_no,
            email_id=self.email_id,
            company_name = self.company_name,
        )


def create_new_contact(party_type, party, contact_person_name, mobile_no, email_id, company_name):
    """
    Create a new Contact record if no contact exists.
    """
    if not party_type or not party:
        frappe.throw("Party Type and Party are required to create a contact.")

    # Check if a contact already exists for this party
    existing_contact = frappe.get_all(
        "Contact",
        filters={
            "first_name": contact_person_name,
            "link_doctype": party_type,
            "link_name": party,
        },
        fields=["name"],
    )

    if existing_contact:
        frappe.msgprint(f"Contact '{contact_person_name}' already exists.", alert=True)
        return existing_contact[0]["name"]

    new_contact = frappe.new_doc("Contact")
    new_contact.first_name = contact_person_name

    if email_id:
        new_contact.append("email_ids", {"email_id": email_id, "is_primary": 1})
    if mobile_no:
        new_contact.append("phone_nos", {"phone": mobile_no, "is_primary_mobile_no": 1})
    if company_name:
        new_contact.company_name = company_name

    new_contact.append("links", {"link_doctype": party_type, "link_name": party})

    new_contact.insert(ignore_permissions=True)
    frappe.db.commit()

    return new_contact.name
