// Copyright (c) 2023, FinByz Tech Pvt. Ltd. and contributors
// For license information, please see license.txt

var calculate_total_expense = function(frm) {
    var total_expense = flt(frm.doc.local_travel_expense) + flt(frm.doc.train_tickets) + flt(frm.doc.flight_ticket) + flt(frm.doc.food_expense)+flt(frm.doc.lodging_cost);
    frm.set_value("total_expense", total_expense);
};
frappe.ui.form.on("Meeting", "local_travel_expense", function(frm) {
    calculate_total_expense(frm);
});
frappe.ui.form.on("Meeting", "train_tickets", function(frm) {
    calculate_total_expense(frm);
});
frappe.ui.form.on("Meeting", "flight_ticket", function(frm) {
    calculate_total_expense(frm);
});
frappe.ui.form.on("Meeting", "food_expense", function(frm) {
    calculate_total_expense(frm);
});
frappe.ui.form.on("Meeting", "lodging_cost", function(frm) {
    calculate_total_expense(frm);
});

frappe.ui.form.on('Meeting', {
	send_mail: function(frm){
		if (frm.is_dirty()){
			frappe.throw("Please Save the Current Document and Then Proceed again")
		}
		else{
			
			frappe.call({
                method: 'frappe.client.get_list',
                args: {
                    doctype: 'Email Account',
                    filters: {
                        enable_outgoing: 1  // Only fetch Gmail accounts
                    },
                    fields: ['name', 'email_id']
                },
                callback: function(response) {
                    const emailAccounts = response.message;

                    if (emailAccounts.length === 0) {
                        frappe.msgprint('No Gmail email accounts found.');
                        return;
                    }

                    // Show dialog to select an email account
                    let dialog = new frappe.ui.Dialog({
                        title: 'Select Email Account',
                        fields: [
                            {
                                label: 'Email Account',
                                fieldname: 'email_account',
                                fieldtype: 'Link',
                                options: 'Email Account',
                                default: emailAccounts[0].name,  // Default to first available Gmail account
                                filters: {
                                    enable_outgoing: 1
                                },
                                read_only: 0
                            }
                        ],
                        primary_action_label: 'Send Mail',
                        primary_action: function() {
                            const selectedAccount = dialog.get_values().email_account;
                            if (!selectedAccount) {
                                frappe.msgprint('Please select an email account.');
                                return;
                            }
                            // Call backend method to send the invitation
                            frm.call('send_mail', { email_account: selectedAccount })
                                .then(() => {
                                    frappe.msgprint('Mail sent successfully!');
                                    dialog.hide();
                                })
                                .catch(err => {
                                    frappe.msgprint('Error: ' + err.message);
                                    dialog.hide();
                                });
                        }
                    });

                    dialog.show();
                }
            });
		}
	},
    contact_by:function(frm){
        if (frm.doc.contact_by && frm.doc.contact_date) {
            // Show a message prompting the user to create a meeting schedule
            frappe.msgprint(`You must create a meeting schedule for Contact By: <b>${frm.doc.contact_by}</b> and Contact Date: <b>${frm.doc.contact_date}</b>.`);
        }
    },
    contact_date:function(frm){
        if (frm.doc.contact_by && frm.doc.contact_date) {
            // Show a message prompting the user to create a meeting schedule
            frappe.msgprint(`You must create a meeting schedule for Contact By: <b>${frm.doc.contact_by}</b> and Contact Date: <b>${frm.doc.contact_date}</b>.`);
        }
    },
    
	refresh: function(frm) {
		frm.fields_dict.contact_person.get_query = function(doc) {
			return {
				query: 'frappe.contacts.doctype.contact.contact.contact_query',
				filters: {
					link_doctype: frm.doc.party_type,
					link_name: frm.doc.party
				}
			}
		};
		frm.fields_dict.meeting_party_representative.grid.get_field("contact").get_query = function(doc,cdt,cdn) {
			return {
				query: 'frappe.contacts.doctype.contact.contact.contact_query',
				filters: {
					link_doctype: frm.doc.party_type,
					link_name: frm.doc.party
				}
			}
		}
		frm.fields_dict.address.get_query = function(doc) {
			return {
				query: 'frappe.contacts.doctype.address.address.address_query',
				filters: {
					link_doctype: frm.doc.party_type,
					link_name: frm.doc.party
				}
			}
		};
        if (frm.doc.workflow_state === "Approved") {
            // Set current time in custom_visitor_checkin field
            // frm.set_df_property("cc_to", 'hidden', 0);
            frm.set_df_property("contact_by", 'hidden', 0);
            frm.set_df_property("contact_date", 'hidden', 0);


            
        }
        if (frm.doc.workflow_state !== "Meeting Started" ) {
            // Set current time in custom_visitor_checkin field
            // frm.set_df_property("cc_to", 'hidden', 0);
            frm.set_df_property("content_writer", 'hidden', 0);


            
        }

	},
	meeting_from(frm) {
		if (frm.doc.meeting_from && !frm.doc.meeting_to){
		    // frm.set_value('scheduled_to',frm.doc.scheduled_from)
			frm.set_value('meeting_to',frappe.datetime.get_datetime_as_string(frappe.datetime.str_to_obj(frm.doc.meeting_from).setHours(frappe.datetime.str_to_obj(frm.doc.meeting_from).getHours() + 1)))
		}
	},
	validate: function(frm){
		if (frm.doc.party && frm.doc.party_type){
			frm.trigger('party')
		}
		frm.trigger('set_link_documents');
		// frm.trigger('calculate_km_wise_expense');

        let message = "<p>The meeting will cover the following agenda points and discussions:</p>";
        message += "<table border='1' style='width:100%; border-collapse:collapse;'>";
        message += "<thead>";
        message += "<tr>";
        message += "<td style='text-align:left; padding:8px;'>Meeting Agenda</td>";
        message += "<td style='text-align:left; padding:8px;'>discussion</td>";
        message += "</tr>";
        message += "</thead>";
        message += "<tbody>";

        // Check if there are rows in the actionables child table
        if (frm.doc.actionables && frm.doc.actionables.length > 0) {
            // Loop through each row in the actionables child table
            frm.doc.actionables.forEach((row) => {
                // Append a table row for each meeting agenda and actionable
                message += "<tr>";
                message += `<td style='padding:8px;'>${row.meeting_agenda || ''}</td>`;
                message += `<td style='padding:8px;'>${row.actionable || ''}</td>`;
                message += "</tr>";
            });
        }

        message += "</tbody>";
        message += "</table>";

        // Set the message in the discussion field
        frm.set_value('discussion', message);


       
	},

	party: function(frm){
		// if(frm.doc.party_type == "Customer" && frm.doc.party)
		// frappe.call({
		// 	method:"meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.get_party_details",
		// 	args:{
		// 		party: frm.doc.party,
		// 		party_type: frm.doc.party_type
		// 	},
		// 	callback: function(r){
		// 		if(r.message){
		// 			frm.set_value('contact_person', r.message.contact_person)
		// 			frm.set_value('email_id', r.message.contact_email)
		// 			frm.set_value('mobile_no', r.message.contact_mobile)
		// 			frm.set_value('contact', r.message.contact_dispaly)
		// 			frm.set_value('address', r.message.customer_address)
		// 			frm.set_value('address_display', r.message.address_display)
		// 			frm.set_value('organization', r.message.organisation);
		// 		}
		// 	}
		// })
	},
	set_link_documents: function(frm){
		if(frm.doc.party){
			if(frm.doc.party_type=="Lead"){
				frm.set_value("lead",frm.doc.party)
			}
			else if(frm.doc.party_type=="Customer"){
				frm.set_value("customer",frm.doc.party)
			}
			else if(frm.doc.party_type=="Opportunity"){
				frm.set_value("opportunity",frm.doc.party)
			}
		}		
	},
	total_kms:function(frm){
		if ((frappe.meta.get_docfield("Meeting", "total_kms")) && (frappe.meta.get_docfield("Meeting", "rate_per_km"))){
			frm.set_value('local_travel_expense',flt(frm.doc.total_kms) * flt(frm.doc.rate_per_km))
		}		
	},
	rate_per_km: function(frm){
		if ((frappe.meta.get_docfield("Meeting", "total_kms")) && (frappe.meta.get_docfield("Meeting", "rate_per_km"))){
			frm.set_value('local_travel_expense',flt(frm.doc.total_kms) * flt(frm.doc.rate_per_km))
		}			
	},
    meeting_arranged_by: function(frm) {
        if (frm.doc.__islocal) {
            frappe.db.get_value("Employee", {"user_id": frm.doc.meeting_arranged_by}, ["name"], function(value) {
                if (value && value.name) {
                    // Check if a row with the specified condition already exists
                    let row_exists = false;
                    $.each(frm.doc.meeting_company_representative || [], function(i, row) {
                        if (row.employee === value.name) {
                            row_exists = true;
                            return false; // Exit the loop
                        }
                    });

                    // If the row doesn't exist, add a new row
                    if (!row_exists) {
                        let row = frm.add_child("meeting_company_representative");
                        frappe.model.set_value(row.doctype, row.name, 'employee', value.name);
                        frm.refresh_field('meeting_company_representative');
                    }
                }
            });
        }
    },
    contact_person: function(frm) {
        if (frm.doc.__islocal) {
            let row_exists = false;
            $.each(frm.doc.meeting_party_representative || [], function(i, row) {
                if (row.contact === frm.doc.contact_person) {
                    row_exists = true;
                    return false; // Exit the loop
                }
            });
            if (!row_exists) {
                let row = frm.add_child("meeting_party_representative");
                frappe.model.set_value(row.doctype, row.name, 'contact', frm.doc.contact_person);
                frm.refresh_field('meeting_party_representative');
            }
        }
    }
});



frappe.ui.form.on('Meeting Actionable', {
    create_task: function (frm, cdt, cdn) {
        const row = locals[cdt][cdn];

        if (row.actionable && row.responsible && row.expected_completion_date) {
            frappe.call({
                method: "meeting_management.meeting_management.doctype.meeting.meeting.create_task",
                args: {
                    actionable: row.actionable,               // Use the meeting agenda as the task subject
                    responsible: row.responsible,             // Employee ID as responsible user
                    exp_start_date: frappe.datetime.now_date(), // Today as the start date
                    exp_end_date: row.expected_completion_date, // Use exp_end_date from the row
                    actionable_row_id: row.name,              // Unique row ID
                    meeting_name: frm.doc.name                // Parent Meeting document name
                },
                callback: function (response) {
                    if (response.message === "exists") {
                        frappe.msgprint(__('A task for this row already exists.'));
                    } else if (response.message === "created") {
                        frappe.msgprint(__('Task created successfully!'));

                        // Refresh the child table to show the updated task ID
                        frm.refresh_field('actionables');
                    }
                }
            });

        } else {
            frappe.msgprint(__('Please fill Actionable, Responsible Employee and Expected End Date for creating task.'));
        }
    }
});
