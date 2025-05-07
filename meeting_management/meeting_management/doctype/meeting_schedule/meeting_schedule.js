// Copyright (c) 2023, FinByz Tech Pvt. Ltd. and contributors
// For license information, please see license.txt


frappe.ui.form.on('Meeting Schedule', {
	refresh: function (frm) {
		frm.trigger("meeting_address");
		if (frm.doc.workflow_state === "Scheduled") {

			frm.add_custom_button(__("Pre Meeting"), function () {
				frappe.model.open_mapped_doc({
					method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.make_pre_meeting",
					frm: frm
				})
			})
		}
		if (frm.doc.workflow_state === "Scheduled") {
			frm.add_custom_button(__("Start Meeting"), function () {
				const now = frappe.datetime.now_datetime();
				const scheduled_from = frm.doc.scheduled_from;
				const scheduled_to = frm.doc.scheduled_to;
		
				const proceed = () => {
					if (frm.doc.meeting_id) {
						frappe.call({
							method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.add_meeting_agendas",
							args: {
								meeting_id: frm.doc.meeting_id,
								source_name: frm.doc.name
							},
							callback: function (r) {
								if (!r.exc) {
									frappe.set_route("Form", "Meeting", frm.doc.meeting_id);
								}
							}
						});
					} else {
						frappe.model.open_mapped_doc({
							method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.make_meeting",
							frm: frm
						});
					}
				};
		
				if (!scheduled_from || !scheduled_to) {
					frappe.msgprint(__('Please set both Scheduled From and Scheduled To.'));
					frm.scroll_to_field("scheduled_from");
					return;
				}
		
				if (now < scheduled_from) {
					// ❌ Too early – must change schedule
					frappe.msgprint(__('Scheduled time is in the future. Please update the Scheduled From and To to start the meeting now.'));
					frm.scroll_to_field("scheduled_from");
					return;
				}
		
				if (now > scheduled_to) {
					// ✅ Too late – ask for confirmation
					frappe.confirm(
						__("This meeting is past its scheduled time. Do you still want to start it?"),
						function () {
							proceed();
						},
						function () {
							frappe.msgprint(__('Please update the Scheduled From and To date-time.'));
							frm.scroll_to_field("scheduled_from");
						}
					);
				} else {
					// ✅ On time – proceed
					proceed();
				}
			});
		}
		
		

		frm.set_query("contact", function() {
            if (!frm.doc.party_type || !frm.doc.party) {
                return;
            }

            return {
                query: "frappe.contacts.doctype.contact.contact.contact_query",
                filters: {
                    link_doctype: frm.doc.party_type,
                    link_name: frm.doc.party
                }
            };
        });


		frm.fields_dict.meeting_address.get_query = function (doc) {
			return {
				query: 'frappe.contacts.doctype.address.address.address_query',
				filters: {
					link_doctype: frm.doc.party_type,
					link_name: frm.doc.party
				}
			}
		};
		frm.fields_dict.meeting_party_representative.grid.get_field("contact").get_query = function (doc, cdt, cdn) {
			
			if (!frm.doc.party_type || !frm.doc.party) {
                return;
            }
	

			return {
				query: 'frappe.contacts.doctype.contact.contact.contact_query',
				filters: {
					link_doctype: frm.doc.party_type,
					link_name: frm.doc.party
				}
			}
		}

		
	},
	// onload: function (frm) {
	// 	if (frm.doc.scheduled_from && frm.doc.scheduled_to) {
	// 		const from = frappe.datetime.str_to_obj(frm.doc.scheduled_from);
	// 		const to = frappe.datetime.str_to_obj(frm.doc.scheduled_to);
	
	// 		const fromTimeIsMidnight = from.getHours() === 0 && from.getMinutes() === 0 && from.getSeconds() === 0;
	// 		const toTimeIsMidnight = to.getHours() === 0 && to.getMinutes() === 0 && to.getSeconds() === 0;
	
	// 		if (fromTimeIsMidnight || toTimeIsMidnight) {
	// 			frappe.msgprint("Please specify both Scheduled From & To Time");
	// 		}
	// 	}
	// },
	
	after_workflow_action: function (frm) {
		if (frm.doc.workflow_state === "Meeting Rescheduled") {
			frm.set_value("scheduled_from", "")
			frm.set_value("scheduled_to", "")

		}
	},
	meeting_arranged_by: function(frm) {
        if (frm.doc.meeting_arranged_by) {
            frappe.call({
                method: "frappe.client.get_value",
                args: {
                    doctype: "Employee",
                    filters: {
                        user_id: frm.doc.meeting_arranged_by
                    },
                    fieldname: "name"
                },
                callback: function(r) {
                    if (r.message) {
                        frm.set_value('employee', r.message.name);
                    } else {
                        frappe.msgprint("No Employee found for selected user.");
                        frm.set_value('employee', null);
                    }
                }
            });
        } else {
            frm.set_value('employee', null);
        }
    },


	email_template: function (frm) {
		frm.call({
			method: "frappe.email.doctype.email_template.email_template.get_email_template",
			args: {
				template_name: frm.doc.email_template,
				doc: frm.doc
			},
			callback: function (r) {

				frm.set_value("invitation_message", r.message.message)

			}
		})
	},


	
	scheduled_from(frm) {
    
        let now = frappe.datetime.now_datetime();

        if (frm.doc.scheduled_from && frm.doc.scheduled_from < now) {
            frappe.msgprint(__('Schedule From DateTime cannot be in the past'));
            frm.set_value('scheduled_from', null);
        }

		if (frm.doc.scheduled_to && frm.doc.scheduled_from) {
			const from_date = new Date(frm.doc.scheduled_from).toDateString();
			const to_date = new Date(frm.doc.scheduled_to).toDateString();

			console.log("from_date", from_date);
			console.log("to_date", to_date);
	
			if (from_date !== to_date) {
				frappe.msgprint(__('Scheduled From and Scheduled To must be on the same date'));
				frm.set_value('scheduled_from', null);
			}
		}
    },

    scheduled_to(frm) {
        let now = frappe.datetime.now_datetime();
        if (frm.doc.scheduled_to && frm.doc.scheduled_to < now) {
            frappe.msgprint(__('Schedule To DateTime cannot be in the past'));
            frm.set_value('scheduled_to', null);
        }

        if (frm.doc.scheduled_to && frm.doc.scheduled_from) {
			if (frm.doc.scheduled_to <= frm.doc.scheduled_from) {
				frappe.msgprint(__('Schedule To DateTime must be after Schedule From DateTime'));
				frm.set_value('scheduled_to', null);
				return;
			}

			const from_date = new Date(frm.doc.scheduled_from).toDateString();
			const to_date = new Date(frm.doc.scheduled_to).toDateString();
			
			if (from_date !== to_date) {
				frappe.msgprint(__('Scheduled From and Scheduled To must be on the same date'));
				frm.set_value('scheduled_to', null);
			}
		}
    },
	validate: function (frm) {
		frm.trigger("set_link_documents");
	},

	party: function (frm) {
		if (frm.doc.party) {
			frm.trigger("get_party_details");
		}
	},
	meeting_address: function (frm) {

		if (frm.doc.meeting_address) {
			// Fetch the address details when the user selects a meeting address
			frappe.call({
				method: 'meeting_management.meeting_management.doctype.meeting.meeting.get_address_message',
				args: {
					meeting_address: frm.doc.meeting_address
				},
				callback: function (r) {
					if (r.message) {
						frm.set_df_property('meeting_details', 'options', r.message);
						frm.set_df_property("meeting_details", "hidden", 0)
					}
				}
			});
		} else {
			frm.set_df_property('meeting_details', 'options', "");
			frm.set_df_property("meeting_details", "hidden", 1)
		}
	},
	set_link_documents: function (frm) {
		if (frm.doc.party) {
			if (frm.doc.party_type == "Lead") {
				frm.set_value("lead", frm.doc.party)
			}
			else if (frm.doc.party_type == "Customer") {
				frm.set_value("customer", frm.doc.party)
			}
			else if (frm.doc.party_type == "Opportunity") {
				frm.set_value("opportunity", frm.doc.party)
			}
		}
	},
	get_party_details: function (frm) {
		frappe.call({
			method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.get_party_details",
			args: {
				party: frm.doc.party,
				party_type: frm.doc.party_type
			},
			callback: function (r) {
				if (r.message) {
					frm.set_value('contact', r.message.contact_person);
					frm.set_value('contact_person_name', r.message.contact_display);
					frm.set_value('mobile_no', r.message.contact_mobile);
					frm.set_value('email_id', r.message.contact_email);
					frm.set_value('organisation', r.message.company_name);
					frm.set_value('meeting_address', r.message.customer_address)
					frm.set_value('meeting_details', r.message.address_display)
				}
			}
		})
	},
	send_invitation: function (frm) {
		if (frm.is_dirty()) {
			frappe.throw("Please save the current document before proceeding.");
		} else {
			if (!frm.doc.email_id) {
				frappe.msgprint("Please update the contact's Email ID and reselect the contact to fetch it.");
				frm.scroll_to_field("contact");
				return;
			}
			
			// Show the email account selection dialog
			frappe.call({
				method: 'frappe.client.get_list',
				args: {
					doctype: 'Email Account',
					filters: {
						enable_outgoing: 1  // Only fetch Gmail accounts
					},
					fields: ['name', 'email_id']
				},
				callback: function (response) {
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
								default: emailAccounts[0].name,
								filters: {
									enable_outgoing: 1
								},
								read_only: 0
							}
						],
						primary_action_label: 'Send Invitation',
						primary_action: function () {
							const selectedAccount = dialog.get_values().email_account;
							if (!selectedAccount) {
								frappe.msgprint('Please select an email account.');
								return;
							}
							// Call backend method to send the invitation
							frm.call('send_invitation', { email_account: selectedAccount })
								.then(() => {
									frappe.msgprint('Invitation sent successfully!');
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
	}
});


