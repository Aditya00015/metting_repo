// Copyright (c) 2023, FinByz Tech Pvt. Ltd. and contributors
// For license information, please see license.txt

let debounceTimers = {};

function debounceValidate(fieldname, callback, delay = 500) {
	if (debounceTimers[fieldname]) clearTimeout(debounceTimers[fieldname]);

	debounceTimers[fieldname] = setTimeout(() => {
		callback();
	}, delay);
}


frappe.ui.form.on('Meeting Schedule', {
	refresh: function (frm) {


		if (!frm.is_new()) {
			frappe.contacts.render_address_and_contact(frm);
			if (frm.doc.workflow_state != "Scheduled") {
			frm.set_df_property('scheduled_from', 'read_only', 1);
			frm.set_df_property('scheduled_to', 'read_only', 1);
			}

		} else {
			frappe.contacts.clear_address_and_contact(frm);
		}
		
		$('.btn-address').hide(); 

		setTimeout(() => {
			// Hide "Start Meeting" action by matching data-label
			$('a.dropdown-item:has(.menu-item-label[data-label="Start%20Meeting"])').hide();
		}, 100);

	
		

		frm.fields_dict.scheduled_from.datepicker.update({
			minDate: new Date(frappe.datetime.get_today()),
		});
		frm.fields_dict.scheduled_to.datepicker.update({
			minDate: new Date(frappe.datetime.get_today()),
		});

		frm.trigger("meeting_address");
		if (frm.doc.workflow_state === "Scheduled") {
			if (!frm.doc.pre_meeting) {

				frm.add_custom_button(__("Pre Meeting"), function () {
					frappe.model.open_mapped_doc({
						method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.make_pre_meeting",
						frm: frm
					})
				})
			} else {
				frm.add_custom_button(__("Go To Pre Meeting"), function () {
					frappe.set_route("Form", "Pre Meeting", frm.doc.pre_meeting);
				})
			}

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
						frappe.call({
							method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.create_new_meeting",
							args: {
								source_name: frm.doc.name
							},
							callback: function (r) {
								if (r.message.name) {
									frappe.set_route("Form", "Meeting", r.message.name);

								}
							}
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
					frappe.msgprint(__('Meeting is scheduled in future, Please update the schedule time to start now'));
					frm.scroll_to_field("scheduled_from");
					frm.set_value("scheduled_from", "");
					frm.set_value("scheduled_to", "");
					return;
				}

				if (now > scheduled_to) {
					frappe.confirm(
						__("This meeting is past its scheduled time. Do you still want to start it?"),
						function () {
							proceed();
						},
						function () {
							frappe.msgprint(__('Please update the Scheduled From and To date-time.'));
							frm.set_value("scheduled_from", "");
							frm.set_value("scheduled_to", "");
							frm.scroll_to_field("scheduled_from");
						}
					);
				} else {
					// Always ask confirmation even when on time
					frappe.confirm(
						__("Are you sure, You want to Start the Meeting?"),
						function () {
							proceed();
						}
					);
				}
			});
		}



		frm.set_query("contact", function () {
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


	},
	  onload: function(frm) {

		
      	$(document).on('mousedown', 'div[role="option"]', function(e) {
            const optionText = $(this).text().trim();

            if (optionText === "Create a new Address" && frappe.router.current_route[1] === "Meeting Schedule") {
                e.preventDefault();
                e.stopImmediatePropagation();

				 frappe.ui.form.on('Address', {
                refresh: function(address_frm) {
                    // Only run on new form
                    if (address_frm.is_new() && !address_frm.doc.links?.length) {
						address_frm.set_value("address_type","Meeting")
                        address_frm.set_value('links', [{
                            link_doctype: frm.doc.party_type,
                            link_name: frm.doc.party
                        }]);
                    }
                }
            });
            }
        });
	},

		   // Inject party_type & party when user creates a new Address
    //     frm.fields_dict.meeting_address.$wrapper.on('click', '.btn-new-doc', function() {
    //         const party_type = frm.doc.party_type;
    //         const party = frm.doc.party;
	// 		console.log(party_type , party);
    //         // Wait for Address form to be loaded
    //         frappe.ui.form.on('Address', {
    //             refresh: function(address_frm) {
    //                 // Only run on new form
    //                 if (address_frm.is_new() && !address_frm.doc.links?.length) {
    //                     address_frm.set_value('links', [{
    //                         link_doctype: party_type,
    //                         link_name: party
    //                     }]);
    //                 }
    //             }
    //         });
    //     });
	//   },

	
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
	before_workflow_action: async function (frm) {
        const actionMessages = {
            "Meeting End": "Are you sure you want to End the Meeting?",
            "Cancel Meeting": "Are you sure you want to Cancel the Meeting?",
        };

        const selectedAction = frm.selected_workflow_action;
        const message = actionMessages[selectedAction] || `Are you sure you want to ${selectedAction}?`;

        return new Promise((resolve, reject) => {
            frappe.dom.unfreeze(); 
            frappe.confirm(`<b>${message}</b>`,
                () => resolve(), 
                () => reject("❌ Action cancelled by user.") 
            );
        });
    },
	
	meeting_arranged_by: function (frm) {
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
				callback: function (r) {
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
		debounceValidate("scheduled_from", () => {
			const now = frappe.datetime.str_to_obj(frappe.datetime.now_datetime());
			const from_time = frappe.datetime.str_to_obj(frm.doc.scheduled_from);

			// Allow a grace period of 60 seconds
			const grace_period_ms = 60 * 1000;

			if (from_time && (now - from_time > grace_period_ms)) {
				frappe.msgprint(__('Schedule From DateTime cannot be in the past'));
				frm.set_value('scheduled_from', null);
				return;
			}

			if (frm.doc.scheduled_from && !frm.doc.scheduled_to) {
				const new_to = new Date(from_time);
				new_to.setHours(new_to.getHours() + 1);
				frm.set_value('scheduled_to', frappe.datetime.get_datetime_as_string(new_to));
			}

			if (frm.doc.scheduled_from && frm.doc.scheduled_to) {
				const from_date = new Date(frm.doc.scheduled_from).toDateString();
				const to_date = new Date(frm.doc.scheduled_to).toDateString();

				if (from_date !== to_date) {
					frappe.msgprint(__('Scheduled From and Scheduled To must be on the same date'));
					frm.set_value('scheduled_from', null);
				}
				if (frm.doc.scheduled_from >= frm.doc.scheduled_to) {
                    frappe.msgprint(__('Schedule From DateTime must be before Schedule To DateTime'));
                    frm.set_value('meeting_from', null);
                }
			}
		});
	},

	scheduled_to(frm) {
		debounceValidate("scheduled_to", () => {
			const now = frappe.datetime.now_datetime();
			const to_time = frappe.datetime.str_to_obj(frm.doc.scheduled_to);

			const grace_period_ms = 60 * 1000;

			if (to_time && (now - to_time > grace_period_ms)) {
				frappe.msgprint(__('Schedule To DateTime cannot be in the past'));
				frm.set_value('scheduled_from', null);
				return;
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
		});
	},

	validate: function (frm) {
		frm.trigger("set_link_documents");
	},

	party: function (frm) {
		frm.trigger("get_party_details");
	},
	after_save: function (frm) {
		frm.set_df_property('email_tab', 'hidden', 0);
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
					// frm.set_value('meeting_details', r.message.address_display)
				}
			}
		})
	},
	  party_type(frm) {
        // Clear the dynamic link field when participant type changes
        frm.set_value('party', '');
    },
	// meeting_address: function (frm) {

	// 	if (frm.doc.meeting_address) {
	// 		// Fetch the address details when the user selects a meeting address
	// 		frappe.call({
	// 			method: 'meeting_management.meeting_management.doctype.meeting.meeting.get_address_message',
	// 			args: {
	// 				meeting_address: frm.doc.meeting_address
	// 			},
	// 			callback: function (r) {
	// 				if (r.message) {
	// 					frm.set_df_property('meeting_details', 'options', r.message);
	// 					frm.set_df_property("meeting_details", "hidden", 0)
	// 				}
	// 			}
	// 		});
	// 	} else {
	// 		frm.set_df_property('meeting_details', 'options', "");
	// 		frm.set_df_property("meeting_details", "hidden", 1)
	// 	}
	// },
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

frappe.ui.form.on('Meeting Agenda', {
    // Triggered when a row is added to the table
    meeting_agendas_add: function(frm, cdt, cdn) {
        let row = locals[cdt][cdn];

        if (frm.doc.scheduled_from) {
            const meetingDate = frappe.datetime.str_to_obj(frm.doc.scheduled_from).toISOString().split("T")[0];
            
            // Set only if date is not set already
            if (!row.date) {
                frappe.model.set_value(cdt, cdn, 'date', meetingDate);
            }
        }
    }
});
